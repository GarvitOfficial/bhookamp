// Verification suite: the finite-difference solver is measured against the
// exact solution of the same equations (Kelvin-Voigt column on a rigid base)
// and against closed-form limits of the transfer function.

import { Profile, transferFunctionRigidBaseKV, transferFunction, linspace, sitePeriod } from './profiles';
import { runColumn } from './column';

export interface VerificationPoint {
  f: number;
  measured: number;
  exact: number;
  error: number; // relative error
}

export interface VerificationResult {
  points: VerificationPoint[];
  meanError: number;
  maxError: number;
  dx: number;
  dt: number;
  cfl: number;
  stableMax: number;
  unstableMax: number;
  unstableDt: number;
}

function harmonicAmplitude(profile: Profile, f: number, dx: number, duration: number, dtOverride?: number) {
  const dtIn = 0.0005;
  const nIn = Math.round(duration / dtIn);
  const input = new Float64Array(nIn);
  for (let i = 0; i < nIn; i++) input[i] = 1e-4 * Math.sin(2 * Math.PI * f * i * dtIn);
  const res = runColumn({ profile, dx, duration, input, inputDt: dtIn, dtOverride });
  const t0 = duration * 0.72;
  const t1 = duration * 0.97;
  let ss = 0;
  let cc = 0;
  let n = 0;
  for (let i = Math.round(t0 / res.dt); i < Math.round(t1 / res.dt); i++) {
    const t = i * res.dt;
    ss += res.surfaceDisp[i] * Math.sin(2 * Math.PI * f * t);
    cc += res.surfaceDisp[i] * Math.cos(2 * Math.PI * f * t);
    n++;
  }
  const amp = (2 * Math.hypot(ss, cc)) / n / 1e-4;
  let peak = 0;
  for (let i = 0; i < res.surfaceDisp.length; i++) peak = Math.max(peak, Math.abs(res.surfaceDisp[i]));
  return { amp, res, peak };
}

export function verifySolver(profile: Profile, dx = 1, freqs = [0.3, 0.5, 0.7, 0.9, 1.1, 1.4, 1.7, 2.0, 2.4, 2.8, 3.2]): VerificationResult {
  const exact = transferFunctionRigidBaseKV(profile, freqs);
  const points: VerificationPoint[] = [];
  let dt = 0;
  let cfl = 0;
  let last = 0;
  for (let i = 0; i < freqs.length; i++) {
    const { amp, res, peak } = harmonicAmplitude(profile, freqs[i], dx, 22);
    dt = res.dt;
    cfl = res.cfl;
    last = peak;
    const ex = Math.hypot(exact.re[i], exact.im[i]);
    points.push({ f: freqs[i], measured: amp, exact: ex, error: Math.abs(amp - ex) / ex });
  }
  const errors = points.map((p) => p.error);
  const meanError = errors.reduce((a, b) => a + b, 0) / errors.length;
  const maxError = Math.max(...errors);

  // stability demonstration: step past the explicit wave limit dt < dx/Vs
  let vsMax = profile.rock.vs;
  for (const l of profile.layers) vsMax = Math.max(vsMax, l.vs);
  const dtCfl = dx / vsMax;
  const unstableDt = dtCfl * 1.55;
  const unstable = harmonicAmplitude(profile, freqs[0], dx, 4, unstableDt);
  return {
    points,
    meanError,
    maxError,
    dx,
    dt,
    cfl,
    stableMax: last,
    unstableMax: unstable.peak,
    unstableDt,
  };
}

export interface ClosedFormCheck {
  name: string;
  statement: string;
  expected: string;
  computed: string;
  pass: boolean;
}

export function closedFormChecks(profile: Profile): ClosedFormCheck[] {
  const checks: ClosedFormCheck[] = [];
  // 1. homogeneous half space: |H| = 1 at every frequency
  const hom: Profile = {
    layers: [{ id: 'rock', thickness: 30, vs: 1200, density: 2400, damping: 0 }],
    rock: { vs: 1200, density: 2400, damping: 0 },
  };
  const tfHom = transferFunction(hom, linspace(0.2, 12, 200));
  let maxDev = 0;
  for (let i = 0; i < tfHom.mag.length; i++) maxDev = Math.max(maxDev, Math.abs(tfHom.mag[i] - 1));
  checks.push({
    name: 'Homogeneous half space',
    statement: 'A layer with the properties of the rock must not amplify anything.',
    expected: '|H| = 1.000 everywhere',
    computed: `max deviation ${maxDev.toExponential(1)}`,
    pass: maxDev < 1e-6,
  });

  // 2. quarter-wavelength resonance of a single layer
  const vs = 200;
  const h = 25;
  const rho = 1800;
  const single: Profile = {
    layers: [{ id: 'soil', thickness: h, vs, density: rho, damping: 1e-4 }],
    rock: { vs: 1200, density: 2400, damping: 0 },
  };
  const f0 = vs / (4 * h);
  const tf = transferFunction(single, linspace(0.1, 10, 4000));
  let best = 0;
  let bestF = 0;
  for (let i = 0; i < tf.mag.length; i++) {
    if (tf.mag[i] > best) { best = tf.mag[i]; bestF = linspace(0.1, 10, 4000)[i]; }
  }
  const alpha = (rho * vs) / (2400 * 1200);
  checks.push({
    name: 'Quarter-wavelength resonance',
    statement: 'A single layer resonates at f = Vs/4H with amplitude 1/impedance ratio.',
    expected: `f = ${f0.toFixed(3)} Hz, |H| = ${(1 / alpha).toFixed(3)}`,
    computed: `f = ${bestF.toFixed(3)} Hz, |H| = ${best.toFixed(3)}`,
    pass: Math.abs(bestF - f0) < 0.02 && Math.abs(best - 1 / alpha) < 0.05,
  });

  // 3. site period consistency
  const tp = sitePeriod(profile);
  checks.push({
    name: 'Site period',
    statement: '4H/Vs of the column, the period a 1-D site responds at.',
    expected: '0.2 s < T < 6 s for a soil profile',
    computed: `T = ${tp.toFixed(2)} s`,
    pass: tp > 0.2 && tp < 6,
  });

  // 4. damping reduces amplification
  const peak = (d: number) => {
    const tfx = transferFunction({ ...single, layers: [{ ...single.layers[0], damping: d }] }, linspace(0.1, 10, 3000));
    return Math.max(...Array.from(tfx.mag));
  };
  const p1 = peak(0.02);
  const p2 = peak(0.08);
  checks.push({
    name: 'Damping controls amplification',
    statement: 'More damping must lower the resonant peak.',
    expected: '|H|peak(2%) > |H|peak(8%)',
    computed: `${p1.toFixed(2)} > ${p2.toFixed(2)}`,
    pass: p1 > p2 * 1.2,
  });

  return checks;
}
