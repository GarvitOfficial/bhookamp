import { describe, expect, it } from 'vitest';
import { fft, ifft } from './fft';
import {
  Profile, transferFunction, linspace, sitePeriod, alluviumSite,
} from './profiles';
import { synthesizeMotion } from './motion';
import { modalFrequencies, stiffnessForPeriod, runBuilding } from './building';
import { verifySolver, closedFormChecks } from './verify';

const G = 9.80665;

describe('fft', () => {
  it('round trips a signal', () => {
    const n = 256;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    const orig = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      orig[i] = Math.sin((2 * Math.PI * 7 * i) / n) + 0.3 * Math.cos((2 * Math.PI * 23 * i) / n);
      re[i] = orig[i];
    }
    fft(re, im);
    ifft(re, im);
    let err = 0;
    for (let i = 0; i < n; i++) err = Math.max(err, Math.abs(re[i] - orig[i]));
    expect(err).toBeLessThan(1e-10);
  });

  it('recovers the amplitude of a pure tone', () => {
    const n = 1024;
    const dt = 0.01;
    const f = 40 / (n * dt);
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = 1.5 * Math.sin(2 * Math.PI * f * i * dt);
    fft(re, im);
    const k = Math.round(f / (1 / (n * dt)));
    const amp = (2 * Math.hypot(re[k], im[k])) / n;
    expect(amp).toBeCloseTo(1.5, 3);
  });
});

describe('analytic transfer function', () => {
  it('is unity for a homogeneous half space', () => {
    const p: Profile = {
      layers: [{ id: 'rock', thickness: 40, vs: 1200, density: 2400, damping: 0 }],
      rock: { vs: 1200, density: 2400, damping: 0 },
    };
    const freqs = linspace(0.05, 20, 400);
    const tf = transferFunction(p, freqs);
    for (let i = 0; i < freqs.length; i++) expect(Math.abs(tf.mag[i] - 1)).toBeLessThan(1e-6);
  });

  it('peaks at the quarter-wavelength frequency with amplitude 1/impedance-ratio', () => {
    const vs = 200;
    const h = 25;
    const rho = 1800;
    const p: Profile = {
      layers: [{ id: 'soil', thickness: h, vs, density: rho, damping: 0.0001 }],
      rock: { vs: 1200, density: 2400, damping: 0 },
    };
    const f0 = vs / (4 * h);
    const freqs = linspace(0.1, 10, 4000);
    const tf = transferFunction(p, freqs);
    let best = 0;
    let bestF = 0;
    for (let i = 0; i < freqs.length; i++) if (tf.mag[i] > best) { best = tf.mag[i]; bestF = freqs[i]; }
    const alpha = (rho * vs) / (2400 * 1200);
    expect(bestF).toBeCloseTo(f0, 1);
    expect(best).toBeCloseTo(1 / alpha, 1);
  });

  it('reduces the peak when damping increases', () => {
    const base = { id: 'soil', thickness: 30, vs: 220, density: 1900 };
    const freqs = linspace(0.1, 10, 2000);
    const peak = (damping: number) => {
      const tf = transferFunction({ layers: [{ ...base, damping }], rock: { vs: 1200, density: 2400, damping: 0.01 } }, freqs);
      return Math.max(...Array.from(tf.mag));
    };
    expect(peak(0.02)).toBeGreaterThan(peak(0.1));
  });

  it('gives a physically sensible site period for the alluvium preset', () => {
    const t = sitePeriod(alluviumSite);
    expect(t).toBeGreaterThan(0.4);
    expect(t).toBeLessThan(3);
  });
});

describe('ground motion synthesis', () => {
  it('hits the requested PGA and is deterministic per seed', () => {
    const a = synthesizeMotion({ pga: 0.2, duration: 20, dt: 0.01, fg: 1.5, zg: 0.6, seed: 42 });
    const b = synthesizeMotion({ pga: 0.2, duration: 20, dt: 0.01, fg: 1.5, zg: 0.6, seed: 42 });
    let peak = 0;
    for (let i = 0; i < a.accel.length; i++) peak = Math.max(peak, Math.abs(a.accel[i]));
    expect(peak).toBeCloseTo(0.2 * G, 3);
    for (let i = 0; i < 100; i++) expect(a.accel[i]).toBe(b.accel[i]);
  });
});

describe('shear building', () => {
  function eigenValues(N: number, k: number, m: number): number[] {
    const A: number[][] = [];
    for (let i = 0; i < N; i++) {
      A.push(new Array(N).fill(0));
      A[i][i] = i === N - 1 ? k : 2 * k;
      if (i > 0) { A[i][i - 1] = -k; A[i - 1][i] = -k; }
    }
    for (let sweep = 0; sweep < 100; sweep++) {
      let off = 0;
      for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) off += A[i][j] ** 2;
      if (off < 1e-20) break;
      for (let p = 0; p < N; p++) {
        for (let q = p + 1; q < N; q++) {
          if (Math.abs(A[p][q]) < 1e-18) continue;
          const theta = (A[q][q] - A[p][p]) / (2 * A[p][q]);
          const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
          const c = 1 / Math.sqrt(t * t + 1);
          const s = t * c;
          for (let i = 0; i < N; i++) {
            const aip = A[i][p];
            const aiq = A[i][q];
            A[i][p] = c * aip - s * aiq;
            A[i][q] = s * aip + c * aiq;
          }
          for (let i = 0; i < N; i++) {
            const api = A[p][i];
            const aqi = A[q][i];
            A[p][i] = c * api - s * aqi;
            A[q][i] = s * api + c * aqi;
          }
        }
      }
    }
    const vals: number[] = [];
    for (let i = 0; i < N; i++) vals.push(A[i][i]);
    return vals.sort((x, y) => x - y).map((v) => Math.sqrt(Math.max(0, v / m)));
  }

  it('matches the closed-form modal frequencies against a numeric eigen-solve', () => {
    const N = 8;
    const m = 4e5;
    const k = 3e8;
    const closed = modalFrequencies(N, k, m);
    const numeric = eigenValues(N, k, m);
    for (let i = 0; i < N; i++) expect(closed[i]).toBeCloseTo(numeric[i], 4);
  });

  it('produces the requested fundamental period', () => {
    const N = 10;
    const m = 4e5;
    const T = 1.2;
    const k = stiffnessForPeriod(N, m, T);
    const w1 = modalFrequencies(N, k, m)[0];
    expect((2 * Math.PI) / w1).toBeCloseTo(T, 6);
  });

  it('resonates when the excitation matches the fundamental period', () => {
    const N = 5;
    const m = 4e5;
    const T = 1.0;
    const dt = 0.01;
    const n = 6000;
    const drive = (freq: number) => {
      const a = new Float64Array(n);
      for (let i = 0; i < n; i++) a[i] = 0.1 * G * Math.sin(2 * Math.PI * freq * i * dt);
      return a;
    };
    const res = runBuilding({ stories: N, storyHeight: 3.2, period: T, damping: 0.05, massPerStory: m }, drive(1 / T), dt);
    const off = runBuilding({ stories: N, storyHeight: 3.2, period: T, damping: 0.05, massPerStory: m }, drive(0.15), dt);
    expect(res.peakDriftRatio).toBeGreaterThan(3 * off.peakDriftRatio);
  });

  it('stays stable (no blow-up) under a strong motion', () => {
    const motion = synthesizeMotion({ pga: 0.5, duration: 20, dt: 0.01, fg: 1.5, zg: 0.6, seed: 7 });
    const res = runBuilding({ stories: 12, storyHeight: 3.2, period: 1.2, damping: 0.05, massPerStory: 4e5 }, motion.accel, motion.dt);
    expect(Number.isFinite(res.peakDriftRatio)).toBe(true);
    expect(res.peakDriftRatio).toBeLessThan(0.2);
    expect(res.peakDriftRatio).toBeGreaterThan(1e-5);
  });
});

describe('solver verification', () => {
  const profile: Profile = {
    layers: [
      { id: 'a', thickness: 20, vs: 180, density: 1800, damping: 0.04 },
      { id: 'b', thickness: 30, vs: 320, density: 1950, damping: 0.03 },
    ],
    rock: { vs: 1100, density: 2400, damping: 0.01 },
  };

  it('reproduces the exact amplification of a layered column', () => {
    const v = verifySolver(profile, 1);
    console.log('verification points', v.points.map((p) => `${p.f}Hz ${p.measured.toFixed(3)}/${p.exact.toFixed(3)}`).join(' '), 'mean', v.meanError.toFixed(4));
    expect(v.meanError).toBeLessThan(0.06);
    expect(v.maxError).toBeLessThan(0.2);
  });

  it('blows up when the CFL limit is exceeded', () => {
    const v = verifySolver(profile, 2);
    expect(v.stableMax).toBeLessThan(1e-2);
    expect(!Number.isFinite(v.unstableMax) || v.unstableMax > 1e2).toBe(true);
  });

  it('passes every closed-form check', () => {
    const checks = closedFormChecks(alluviumSite);
    for (const c of checks) expect(c.pass).toBe(true);
  });
});
