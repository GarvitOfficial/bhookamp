// 1D finite-difference solution of the SH-wave equation in a layered column
// with a rigid base:
//   rho u_tt = d/dz ( mu du/dz ),  u(0,t) = 0,  du/dz(0) = 0 at the surface
// Explicit second order in time and space with harmonic averaging of the
// shear modulus at layer interfaces. This is the standard verification case:
// its exact solution is H(w) = 1/M22(w) with M the transfer matrix of the
// stack, so the solver can be checked against closed form.

import { Profile, atDepth, soilDepth } from './profiles';

export interface ColumnOptions {
  profile: Profile;
  dx: number;
  duration: number;
  input: Float64Array; // prescribed base displacement history
  inputDt: number;
  /** reference frequency (Hz) at which layer damping ratios are exact */
  dampingRefHz?: number;
  /** force a time step (used to demonstrate the CFL stability limit) */
  dtOverride?: number;
}

export interface ColumnResult {
  dt: number;
  dx: number;
  surfaceDisp: Float64Array;
  surfaceAccel: Float64Array;
  baseDisp: Float64Array;
  samples: number;
  cfl: number;
}

export function runColumn(opt: ColumnOptions): ColumnResult {
  const { profile, dx, input, inputDt } = opt;
  const H = soilDepth(profile);
  const n = Math.round(H / dx) + 1;

  const rho = new Float64Array(n);
  const mu = new Float64Array(n);
  const eta = new Float64Array(n);
  const omegaRef = 2 * Math.PI * (opt.dampingRefHz ?? 1.5);
  for (let i = 0; i < n; i++) {
    const depth = Math.min(i * dx, H - 1e-9);
    const p = atDepth(profile, depth);
    rho[i] = p.density;
    mu[i] = p.density * p.vs * p.vs;
    // Kelvin-Voigt viscosity matching the damping ratio at omegaRef
    eta[i] = (2 * p.damping * mu[i]) / omegaRef;
  }
  const muFace = new Float64Array(n + 1);
  for (let i = 1; i < n; i++) {
    const a = mu[i - 1];
    const b = mu[i];
    muFace[i] = (2 * a * b) / (a + b);
  }
  muFace[0] = mu[0];
  muFace[n] = mu[n - 1];
  const etaFace = new Float64Array(n + 1);
  for (let i = 1; i < n; i++) {
    const a = eta[i - 1];
    const b = eta[i];
    etaFace[i] = a + b > 0 ? (2 * a * b) / (a + b) : 0;
  }
  etaFace[0] = eta[0];
  etaFace[n] = eta[n - 1];

  let vsMax = 0;
  let nuMax = 0;
  for (let i = 0; i < n; i++) {
    vsMax = Math.max(vsMax, Math.sqrt(mu[i] / rho[i]));
    nuMax = Math.max(nuMax, eta[i] / rho[i]);
  }
  const dtMax = dx / vsMax;
  // the Kelvin-Voigt term is diffusive: it adds its own explicit stability limit
  const dtViscous = nuMax > 0 ? (0.3 * dx * dx) / (2 * nuMax) : Infinity;
  const dt = opt.dtOverride ?? Math.min(0.45 * dtMax, dtViscous);
  const cfl = dt / dtMax;
  const steps = Math.ceil(opt.duration / dt);

  const u = new Float64Array(n);
  const uPrev = new Float64Array(n);
  const uNext = new Float64Array(n);
  const surfaceDisp = new Float64Array(steps);
  const surfaceAccel = new Float64Array(steps);
  const baseDisp = new Float64Array(steps);

  const sampleInput = (t: number): number => {
    const x = t / inputDt;
    const i0 = Math.floor(x);
    if (i0 < 0 || i0 >= input.length - 1) return 0;
    const f = x - i0;
    return input[i0] * (1 - f) + input[i0 + 1] * f;
  };

  for (let s = 1; s <= steps; s++) {
    const t = s * dt;
    for (let i = 1; i < n - 1; i++) {
      const duR = u[i + 1] - u[i];
      const duL = u[i] - u[i - 1];
      const dvR = (u[i + 1] - uPrev[i + 1]) / dt - (u[i] - uPrev[i]) / dt;
      const dvL = (u[i] - uPrev[i]) / dt - (u[i - 1] - uPrev[i - 1]) / dt;
      const lap = (muFace[i + 1] * duR - muFace[i] * duL) / (dx * dx);
      const lapV = (etaFace[i + 1] * dvR - etaFace[i] * dvL) / (dx * dx);
      uNext[i] = 2 * u[i] - uPrev[i] + (dt * dt * (lap + lapV)) / rho[i];
    }
    // free surface: mirrored ghost node
    const lapTop = (2 * muFace[1] * (u[1] - u[0])) / (dx * dx);
    const lapTopV = (2 * etaFace[1] * ((u[1] - uPrev[1]) / dt - (u[0] - uPrev[0]) / dt)) / (dx * dx);
    uNext[0] = 2 * u[0] - uPrev[0] + (dt * dt * (lapTop + lapTopV)) / rho[0];
    // rigid base: prescribed displacement
    uNext[n - 1] = sampleInput(t);

    surfaceDisp[s - 1] = uNext[0];
    baseDisp[s - 1] = uNext[n - 1];
    surfaceAccel[s - 1] = (uNext[0] - 2 * u[0] + uPrev[0]) / (dt * dt);
    uPrev.set(u);
    u.set(uNext);
  }

  return { dt, dx, surfaceDisp, surfaceAccel, baseDisp, samples: steps, cfl };
}
