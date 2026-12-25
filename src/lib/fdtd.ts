// 2D SH-wave field: rho u_tt = div( mu grad u ), explicit second order,
// harmonic averaging of mu at faces, Cerjan sponge on the absorbing edges.
// Supports a flat layered site or a sedimentary basin (curved bedrock
// interface), where 2D effects that a 1D column cannot capture (edge-
// generated surface waves, basin trapping) show up.

import { Profile, atDepth, soilDepth } from './profiles';

export interface FieldOptions {
  profile: Profile;
  geometry: 'flat' | 'basin';
  width: number;
  depth: number;
  dx: number;
  duration: number;
  sourceX: number;
  sourceZ: number;
  sourceFreq: number;
  amplitude: number;
}

export interface FieldState {
  nx: number;
  nz: number;
  dx: number;
  dt: number;
  width: number;
  depth: number;
  rho: Float64Array;
  mu: Float64Array;
  muFx: Float64Array;
  muFz: Float64Array;
  interfaceDepth: Float64Array;
  u: Float64Array;
  uPrev: Float64Array;
  uNext: Float64Array;
  sponge: Float64Array;
  step: number;
  totalSteps: number;
  soilDepth: number;
  sourceIdx: number;
  sourcePatch: Array<{ idx: number; w: number }>;
}

export function buildField(opt: FieldOptions): FieldState {
  const nx = Math.round(opt.width / opt.dx);
  const nz = Math.round(opt.depth / opt.dx);
  const H = soilDepth(opt.profile);
  const rho = new Float64Array(nx * nz);
  const mu = new Float64Array(nx * nz);
  const interfaceDepth = new Float64Array(nx);

  const sigma = opt.width * 0.22;
  const xc = opt.width * 0.5;

  for (let i = 0; i < nx; i++) {
    const x = (i + 0.5) * opt.dx;
    let localH = H;
    if (opt.geometry === 'basin') {
      const lens = Math.exp(-((x - xc) ** 2) / (2 * sigma * sigma));
      localH = H * (0.18 + 0.82 * lens);
    }
    interfaceDepth[i] = localH;
    for (let j = 0; j < nz; j++) {
      const z = (j + 0.5) * opt.dx;
      let p: { vs: number; density: number; damping: number };
      if (z >= localH) p = opt.profile.rock;
      else p = atDepth(opt.profile, Math.min((z / localH) * H, H - 1e-6));
      const idx = i * nz + j;
      rho[idx] = p.density;
      mu[idx] = p.density * p.vs * p.vs;
    }
  }

  const muFx = new Float64Array(nx * nz);
  const muFz = new Float64Array(nx * nz);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const idx = i * nz + j;
      const right = i + 1 < nx ? mu[(i + 1) * nz + j] : mu[idx];
      const down = j + 1 < nz ? mu[i * nz + j + 1] : mu[idx];
      muFx[idx] = (2 * mu[idx] * right) / (mu[idx] + right || 1);
      muFz[idx] = (2 * mu[idx] * down) / (mu[idx] + down || 1);
    }
  }

  let vsMax = opt.profile.rock.vs;
  for (let i = 0; i < rho.length; i++) vsMax = Math.max(vsMax, Math.sqrt(mu[i] / rho[i]));
  const dt = (0.42 * opt.dx) / (vsMax * Math.SQRT2);

  const sponge = new Float64Array(nx * nz).fill(1);
  const edge = Math.max(8, Math.round(Math.min(nx, nz) * 0.14));
  const cSponge = 30 / (edge * edge * edge);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const d = Math.min(i, nx - 1 - i, nz - 1 - j);
      if (d < edge) sponge[i * nz + j] = Math.exp(-cSponge * (edge - d) * (edge - d));
    }
  }

  const si = Math.min(nx - 2, Math.max(1, Math.round(opt.sourceX / opt.dx)));
  const sj = Math.min(nz - 2, Math.max(1, Math.round(opt.sourceZ / opt.dx)));
  // A point source on a collocated grid excites the checkerboard (even-odd)
  // mode of the scheme, so the source is spread over a small Gaussian patch.
  const sourcePatch: Array<{ idx: number; w: number }> = [];
  const radius = 3;
  let wsum = 0;
  for (let di = -radius; di <= radius; di++) {
    for (let dj = -radius; dj <= radius; dj++) {
      const ii = si + di;
      const jj = sj + dj;
      if (ii < 1 || ii > nx - 2 || jj < 1 || jj > nz - 2) continue;
      const w = Math.exp(-(di * di + dj * dj) / (2 * 1.2 * 1.2));
      sourcePatch.push({ idx: ii * nz + jj, w });
      wsum += w;
    }
  }
  for (const p of sourcePatch) p.w /= wsum;

  return {
    nx, nz, dx: opt.dx, dt,
    width: opt.width, depth: opt.depth,
    rho, mu, muFx, muFz, interfaceDepth,
    u: new Float64Array(nx * nz),
    uPrev: new Float64Array(nx * nz),
    uNext: new Float64Array(nx * nz),
    sponge, step: 0,
    totalSteps: Math.ceil(opt.duration / dt),
    soilDepth: H,
    sourceIdx: si * nz + sj,
    sourcePatch,
  };
}

/** Advance the field by nSteps; src(t) returns the source amplitude. */
export function stepField(st: FieldState, nSteps: number, src: (t: number) => number): void {
  const { nx, nz, dx, rho, muFx, muFz, sponge } = st;
  const dt2 = st.dt * st.dt;
  const dx2 = dx * dx;
  for (let s = 0; s < nSteps; s++) {
    const t = st.step * st.dt;
    const { u, uPrev, uNext } = st;
    for (let i = 1; i < nx - 1; i++) {
      const base = i * nz;
      for (let j = 1; j < nz - 1; j++) {
        const idx = base + j;
        const dudxR = (u[idx + nz] - u[idx]) * muFx[idx];
        const dudxL = (u[idx] - u[idx - nz]) * muFx[idx - nz];
        const dudzD = (u[idx + 1] - u[idx]) * muFz[idx];
        const dudzU = (u[idx] - u[idx - 1]) * muFz[idx - 1];
        const lap = (dudxR - dudxL + dudzD - dudzU) / dx2;
        uNext[idx] = (2 * u[idx] - uPrev[idx] + (dt2 * lap) / rho[idx]) * sponge[idx];
      }
    }
    for (let i = 0; i < nx; i++) {
      uNext[i * nz] = uNext[i * nz + 1] * 0.9;
      uNext[i * nz + nz - 1] = uNext[i * nz + nz - 2] * 0.9;
    }
    for (let j = 0; j < nz; j++) {
      uNext[j] = uNext[nz + j] * 0.9;
      uNext[(nx - 1) * nz + j] = uNext[(nx - 2) * nz + j] * 0.9;
    }
    const srcVal = src(t);
    if (srcVal !== 0) {
      for (const p of st.sourcePatch) uNext[p.idx] += srcVal * p.w * dt2;
    }
    st.uPrev.set(u);
    st.u.set(uNext);
    st.step++;
  }
}

/** Downsampled snapshot, row-major (z rows, x columns) so it maps straight to ImageData. */
export function snapshot(st: FieldState, factor = 2): Float32Array {
  const w = Math.floor(st.nx / factor);
  const h = Math.floor(st.nz / factor);
  const out = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) out[j * w + i] = st.u[i * factor * st.nz + j * factor];
  }
  return out;
}
