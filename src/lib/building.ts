// Equivalent shear-frame building: N lumped floor masses, uniform story
// stiffness, Rayleigh damping, direct integration with Newmark-beta (average
// acceleration, unconditionally stable). Story drift is what drives damage,
// so the model reports peak inter-story drift ratio per story.

export interface BuildingOptions {
  stories: number;
  storyHeight: number; // m
  period: number; // s, fundamental fixed-base period
  damping: number; // fraction of critical
  massPerStory: number; // kg
}

export interface BuildingResult {
  roofDisp: Float64Array;
  driftRatio: Float64Array;
  peakDriftRatio: number;
  peakRoofDisp: number;
  peakRoofAccel: number;
  storyDisp: Float64Array;
  storyDriftHist: Float64Array; // [step][story] flattened drift history
  nSteps: number;
}

/** Uniform shear-building modal frequencies, closed form. */
export function modalFrequencies(stories: number, k: number, m: number): number[] {
  const wn = Math.sqrt(k / m);
  const out: number[] = [];
  for (let n = 1; n <= stories; n++) out.push(2 * wn * Math.sin(((2 * n - 1) * Math.PI) / (2 * (2 * stories + 1))));
  return out;
}

/** Story stiffness that produces the requested fundamental period. */
export function stiffnessForPeriod(stories: number, m: number, period: number): number {
  const w1 = (2 * Math.PI) / period;
  const shape = 2 * Math.sin(Math.PI / (2 * (2 * stories + 1)));
  return m * (w1 / shape) ** 2;
}

/** Solve a tridiagonal system: a[i] x[i-1] + b[i] x[i] + c[i] x[i+1] = d[i]. */
function solveTridiagonal(a: Float64Array, b: Float64Array, c: Float64Array, d: Float64Array): Float64Array {
  const n = d.length;
  const cp = new Float64Array(n);
  const dp = new Float64Array(n);
  const x = new Float64Array(n);
  cp[0] = c[0] / b[0];
  dp[0] = d[0] / b[0];
  for (let i = 1; i < n; i++) {
    const den = b[i] - a[i] * cp[i - 1];
    cp[i] = c[i] / den;
    dp[i] = (d[i] - a[i] * dp[i - 1]) / den;
  }
  x[n - 1] = dp[n - 1];
  for (let i = n - 2; i >= 0; i--) x[i] = dp[i] - cp[i] * x[i + 1];
  return x;
}

export function runBuilding(opt: BuildingOptions, groundAccel: Float64Array, dt: number): BuildingResult {
  const N = opt.stories;
  const m = opt.massPerStory;
  const h = opt.storyHeight;
  const k = stiffnessForPeriod(N, m, opt.period);
  const w = modalFrequencies(N, k, m);
  const w1 = w[0];
  const w2 = w[Math.min(1, w.length - 1)];
  const zeta = opt.damping;
  const a0 = (2 * zeta * w1 * w2) / (w1 + w2);
  const a1 = (2 * zeta) / (w1 + w2);

  // stiffness matrix K: diag 2k (top floor: k), sub/super-diagonals -k
  const diag = new Float64Array(N);
  const sub = new Float64Array(N);
  const sup = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    diag[i] = i === N - 1 ? k : 2 * k;
    sub[i] = i > 0 ? -k : 0;
    sup[i] = i < N - 1 ? -k : 0;
  }

  // Rayleigh damping C = a0 M + a1 K
  const cd = new Float64Array(N);
  const csub = new Float64Array(N);
  const csup = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    cd[i] = a0 * m + a1 * diag[i];
    csub[i] = a1 * sub[i];
    csup[i] = a1 * sup[i];
  }

  const gamma = 0.5;
  const beta = 0.25;
  const c1 = 1 / (beta * dt * dt);
  const c2 = 1 / (beta * dt);
  const c3 = 1 / (2 * beta) - 1;
  const g1 = gamma / (beta * dt);
  const g2 = gamma / beta - 1;
  const g3 = dt * (gamma / (2 * beta) - 1);

  // a1 = c1 M + g1 C, a2 = c2 M + g2 C, a3 = c3 M + g3 C
  const a1d = new Float64Array(N), a1sub = new Float64Array(N), a1sup = new Float64Array(N);
  const a2d = new Float64Array(N), a2sub = new Float64Array(N), a2sup = new Float64Array(N);
  const a3d = new Float64Array(N), a3sub = new Float64Array(N), a3sup = new Float64Array(N);
  const keffD = new Float64Array(N), keffSub = new Float64Array(N), keffSup = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    a1d[i] = c1 * m + g1 * cd[i];
    a1sub[i] = g1 * csub[i];
    a1sup[i] = g1 * csup[i];
    a2d[i] = c2 * m + g2 * cd[i];
    a2sub[i] = g2 * csub[i];
    a2sup[i] = g2 * csup[i];
    a3d[i] = c3 * m + g3 * cd[i];
    a3sub[i] = g3 * csub[i];
    a3sup[i] = g3 * csup[i];
    keffD[i] = diag[i] + a1d[i];
    keffSub[i] = sub[i] + a1sub[i];
    keffSup[i] = sup[i] + a1sup[i];
  }

  const u = new Float64Array(N);
  const v = new Float64Array(N);
  const acc = new Float64Array(N);
  const nSteps = groundAccel.length;
  const roofDisp = new Float64Array(nSteps);
  const storyDriftHist = new Float64Array(nSteps * N);
  const peakDrift = new Float64Array(N).fill(0);
  let peakRoof = 0;
  let peakRoofAccel = 0;

  const rhs = new Float64Array(N);
  const uNew = new Float64Array(N);
  const vNew = new Float64Array(N);
  const accNew = new Float64Array(N);

  for (let s = 0; s < nSteps; s++) {
    const ag = groundAccel[s];
    for (let i = 0; i < N; i++) {
      const um = i > 0 ? u[i - 1] : 0;
      const up = i < N - 1 ? u[i + 1] : 0;
      const vm = i > 0 ? v[i - 1] : 0;
      const vp = i < N - 1 ? v[i + 1] : 0;
      const am = i > 0 ? acc[i - 1] : 0;
      const ap = i < N - 1 ? acc[i + 1] : 0;
      const a1u = a1d[i] * u[i] + a1sub[i] * um + a1sup[i] * up;
      const a2v = a2d[i] * v[i] + a2sub[i] * vm + a2sup[i] * vp;
      const a3a = a3d[i] * acc[i] + a3sub[i] * am + a3sup[i] * ap;
      rhs[i] = -m * ag + a1u + a2v + a3a;
    }
    const sol = solveTridiagonal(keffSub, keffD, keffSup, rhs);
    uNew.set(sol);
    for (let i = 0; i < N; i++) {
      accNew[i] = c1 * (uNew[i] - u[i]) - c2 * v[i] - c3 * acc[i];
      vNew[i] = v[i] + dt * ((1 - gamma) * acc[i] + gamma * accNew[i]);
    }
    u.set(uNew);
    v.set(vNew);
    acc.set(accNew);
    roofDisp[s] = u[N - 1];
    peakRoof = Math.max(peakRoof, Math.abs(u[N - 1]));
    peakRoofAccel = Math.max(peakRoofAccel, Math.abs(acc[N - 1] + ag));
    for (let i = 0; i < N; i++) {
      const below = i > 0 ? u[i - 1] : 0;
      const d = (u[i] - below) / h;
      storyDriftHist[s * N + i] = d;
      peakDrift[i] = Math.max(peakDrift[i], Math.abs(d));
    }
  }

  let peak = 0;
  for (let i = 0; i < N; i++) peak = Math.max(peak, peakDrift[i]);
  return {
    roofDisp,
    driftRatio: peakDrift,
    peakDriftRatio: peak,
    peakRoofDisp: peakRoof,
    peakRoofAccel,
    storyDisp: roofDisp,
    storyDriftHist,
    nSteps,
  };
}
