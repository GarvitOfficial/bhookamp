// Synthetic strong ground motion: Clough-Penzien filtered white noise with a
// Jennings amplitude envelope, scaled to a target peak ground acceleration.
// References: Kanai (1957); Tajimi (1960); Clough & Penzien (1975);
// Jennings, Housner & Tsai (1969).

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface MotionOptions {
  pga: number; // peak ground acceleration, g
  duration: number; // s
  dt: number; // s
  fg: number; // Kanai-Tajimi predominant frequency, Hz
  zg: number; // Kanai-Tajimi damping
  seed: number;
}

export interface Motion {
  accel: Float64Array; // m/s^2
  dt: number;
  pga: number;
}

const G = 9.80665;

export function synthesizeMotion(opt: MotionOptions): Motion {
  const n = 1 << Math.round(Math.log2(Math.max(64, Math.round(opt.duration / opt.dt))));
  const dt = opt.duration / n;
  const rnd = mulberry32(opt.seed);
  const re = new Float64Array(n);
  const im = new Float64Array(n);

  const wg = 2 * Math.PI * opt.fg;
  const wf = 2 * Math.PI * 0.12; // Clough-Penzien high-pass corner
  const zf = 0.6;
  const df = 1 / (n * dt);

  for (let k = 1; k < n / 2; k++) {
    const w = 2 * Math.PI * k * df;
    const r = w / wg;
    const kt = (1 + 4 * opt.zg * opt.zg * r * r) / ((1 - r * r) ** 2 + 4 * opt.zg * opt.zg * r * r);
    const q = w / wf;
    const hp = q ** 4 / ((1 - q * q) ** 2 + 4 * zf * zf * q * q);
    const amp = Math.sqrt(kt * hp * df);
    const phase = 2 * Math.PI * rnd();
    re[k] = amp * Math.cos(phase);
    im[k] = amp * Math.sin(phase);
    re[n - k] = re[k];
    im[n - k] = -im[k];
  }

  // inverse transform without scaling by 1/n here (amplitude is normalised below)
  const tmpIm = new Float64Array(im);
  const tmpRe = new Float64Array(re);
  // ifft (in place, conjugate trick)
  for (let i = 0; i < n; i++) tmpIm[i] = -tmpIm[i];
  fftInPlace(tmpRe, tmpIm);
  for (let i = 0; i < n; i++) { tmpRe[i] /= n; tmpIm[i] = -tmpIm[i] / n; }

  const accel = new Float64Array(n);
  const t1 = 0.12 * n * dt;
  const t2 = 0.5 * n * dt;
  const total = n * dt;
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    let env: number;
    if (t < t1) env = (t / t1) ** 2;
    else if (t <= t2) env = 1;
    else env = Math.exp((-4.5 * (t - t2)) / Math.max(1e-6, total - t2));
    accel[i] = tmpRe[i] * env;
  }

  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(accel[i]));
  const scale = peak > 0 ? (opt.pga * G) / peak : 0;
  for (let i = 0; i < n; i++) accel[i] *= scale;

  return { accel, dt, pga: opt.pga };
}

// local copy of the radix-2 FFT to keep this module dependency-light
function fftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k], ai = im[i + k];
        const br = re[i + k + len / 2], bi = im[i + k + len / 2];
        const tr = br * cr - bi * ci;
        const ti = br * ci + bi * cr;
        re[i + k] = ar + tr; im[i + k] = ai + ti;
        re[i + k + len / 2] = ar - tr; im[i + k + len / 2] = ai - ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

/** Ricker (Mexican hat) wavelet, the classic source pulse for wave solvers. */
export function ricker(t: number, f0: number): number {
  const a = Math.PI * Math.PI * f0 * f0 * t * t;
  return (1 - 2 * a) * Math.exp(-a);
}

/** A short broadband pulse used to measure transfer functions in the time domain. */
export function verificationPulse(n: number, dt: number, f0 = 5): Float64Array {
  const out = new Float64Array(n);
  const t0 = n * dt * 0.12;
  for (let i = 0; i < n; i++) out[i] = ricker(i * dt - t0, f0);
  return out;
}

/** One-sided Fourier amplitude spectrum of a signal, in the signal's own units. */
export function fourierAmplitude(signal: Float64Array, dt: number): { freqs: Float64Array; amp: Float64Array } {
  const n = signal.length;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  re.set(signal);
  fftInPlace(re, im);
  const half = n / 2;
  const freqs = new Float64Array(half);
  const amp = new Float64Array(half);
  for (let k = 0; k < half; k++) {
    freqs[k] = k / (n * dt);
    amp[k] = (2 * Math.hypot(re[k], im[k])) / n;
  }
  return { freqs, amp };
}
