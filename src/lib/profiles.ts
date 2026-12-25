// Layered soil profiles and the exact (Haskell-Thomson transfer matrix)
// SH-wave transfer function for vertically propagating waves, including
// hysteretic damping through a complex shear modulus.
//
// Reference: Schnabel, Lysmer & Seed (1972) "SHAKE"; Kramer (1996)
// Geotechnical Earthquake Engineering, ch. 7.

export interface Layer {
  id: string;
  thickness: number; // m
  vs: number; // m/s
  density: number; // kg/m3
  damping: number; // hysteretic damping ratio (fraction)
}

export interface Rock {
  vs: number;
  density: number;
  damping: number;
}

export interface Profile {
  layers: Layer[];
  rock: Rock;
}

export interface Complex {
  re: number;
  im: number;
}

export const cAdd = (a: Complex, b: Complex): Complex => ({ re: a.re + b.re, im: a.im + b.im });
export const cMul = (a: Complex, b: Complex): Complex => ({
  re: a.re * b.re - a.im * b.im,
  im: a.re * b.im + a.im * b.re,
});
export const cDiv = (a: Complex, b: Complex): Complex => {
  const d = b.re * b.re + b.im * b.im;
  return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
};

/** Complex shear modulus mu* = rho Vs^2 (1 - 2 i zeta).
 *  Sign convention: e^{-i w t}, so a wave travelling in +z is e^{+i k z} with
 *  Im(k) > 0 and attenuates with depth. */
export function complexModulus(vs: number, density: number, damping: number): Complex {
  return { re: density * vs * vs, im: -density * vs * vs * 2 * damping };
}

/** Complex shear-wave velocity Vs* = Vs sqrt(1 - 2 i zeta). */
export function complexVs(vs: number, damping: number): Complex {
  const mag = Math.hypot(1, 2 * damping);
  const ang = -Math.atan2(2 * damping, 1) / 2;
  const r = Math.sqrt(mag);
  return { re: vs * r * Math.cos(ang), im: vs * r * Math.sin(ang) };
}

export function soilDepth(profile: Profile): number {
  return profile.layers.reduce((s, l) => s + l.thickness, 0);
}

/** Properties at a depth measured downward from the ground surface. */
export function atDepth(profile: Profile, depth: number): { vs: number; density: number; damping: number } {
  let d = 0;
  for (const l of profile.layers) {
    if (depth <= d + l.thickness + 1e-9) return { vs: l.vs, density: l.density, damping: l.damping };
    d += l.thickness;
  }
  return { vs: profile.rock.vs, density: profile.rock.density, damping: profile.rock.damping };
}

/**
 * Exact transfer function |u_surface / u_rock_outcrop| for a stack of
 * horizontal layers over an elastic half space.
 *
 * Each layer contributes the Haskell-Thomson matrix
 *   [ cos(kh)      -sin(kh)/(k mu) ]
 *   [ k mu sin(kh)  cos(kh)       ]
 * and, with zero traction at the free surface,
 *   H(w) = 1 / (M22 + M21 / (i w Z_rock)).
 */
export function transferFunction(profile: Profile, freqs: number[]): { re: Float64Array; im: Float64Array; mag: Float64Array } {
  const n = freqs.length;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const mag = new Float64Array(n);
  const zRock = profile.rock.density * profile.rock.vs;

  for (let i = 0; i < n; i++) {
    const f = freqs[i];
    const w = 2 * Math.PI * f;
    if (w < 1e-9) {
      re[i] = 1; im[i] = 0; mag[i] = 1;
      continue;
    }
    let m11: Complex = { re: 1, im: 0 };
    let m12: Complex = { re: 0, im: 0 };
    let m21: Complex = { re: 0, im: 0 };
    let m22: Complex = { re: 1, im: 0 };

    for (const layer of profile.layers) {
      if (layer.thickness <= 0) continue;
      const vsC = complexVs(layer.vs, layer.damping);
      const mu = complexModulus(layer.vs, layer.density, layer.damping);
      const k = cDiv({ re: w, im: 0 }, vsC);
      const kh: Complex = { re: k.re * layer.thickness, im: k.im * layer.thickness };
      const c = { re: Math.cos(kh.re) * Math.cosh(kh.im), im: -Math.sin(kh.re) * Math.sinh(kh.im) };
      const s = { re: Math.sin(kh.re) * Math.cosh(kh.im), im: Math.cos(kh.re) * Math.sinh(kh.im) };
      const kMu = cMul(k, mu);
      const a: Complex = c;
      const b: Complex = cDiv({ re: -s.re, im: -s.im }, kMu);
      const cc: Complex = cMul(kMu, s);
      const d: Complex = c;
      const n11 = cAdd(cMul(m11, a), cMul(m12, cc));
      const n12 = cAdd(cMul(m11, b), cMul(m12, d));
      const n21 = cAdd(cMul(m21, a), cMul(m22, cc));
      const n22 = cAdd(cMul(m21, b), cMul(m22, d));
      m11 = n11; m12 = n12; m21 = n21; m22 = n22;
    }

    const denom = cAdd(m22, cDiv(m21, { re: 0, im: w * zRock }));
    const h = cDiv({ re: 1, im: 0 }, denom);
    // the transfer matrix is derived with the e^{+i w t} convention; the FFT
    // pipeline uses e^{-i w t}, so the phase is conjugated here.
    re[i] = h.re;
    im[i] = -h.im;
    mag[i] = Math.hypot(h.re, h.im);
  }
  return { re, im, mag };
}

/** Fundamental site period, 4H/Vs averaged over the column (approximation). */
export function sitePeriod(profile: Profile): number {
  let travel = 0;
  for (const l of profile.layers) travel += l.thickness / l.vs;
  return 4 * travel;
}

export function logspace(f0: number, f1: number, n: number): number[] {
  const out: number[] = [];
  const a = Math.log10(f0);
  const b = Math.log10(f1);
  for (let i = 0; i < n; i++) out.push(Math.pow(10, a + ((b - a) * i) / (n - 1)));
  return out;
}

export function linspace(f0: number, f1: number, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(f0 + ((f1 - f0) * i) / (n - 1));
  return out;
}

/** Peak of |H| in a band, and the frequency where it occurs. */
export function spectralPeak(freqs: number[], mag: Float64Array, fMin = 0.2, fMax = 12): { f: number; amp: number } {
  let best = 0;
  let bestF = 0;
  for (let i = 0; i < freqs.length; i++) {
    if (freqs[i] < fMin || freqs[i] > fMax) continue;
    if (mag[i] > best) { best = mag[i]; bestF = freqs[i]; }
  }
  return { f: bestF, amp: best };
}

// --- Presets -----------------------------------------------------------------

export const rockSite: Profile = {
  layers: [{ id: 'weathered', thickness: 6, vs: 620, density: 2100, damping: 0.02 }],
  rock: { vs: 1400, density: 2500, damping: 0.005 },
};

export const alluviumSite: Profile = {
  layers: [
    { id: 'fill', thickness: 12, vs: 180, density: 1800, damping: 0.04 },
    { id: 'soft-silt', thickness: 28, vs: 240, density: 1850, damping: 0.035 },
    { id: 'stiff-clay', thickness: 40, vs: 320, density: 1950, damping: 0.03 },
    { id: 'dense-sand', thickness: 40, vs: 420, density: 2000, damping: 0.025 },
  ],
  rock: { vs: 1200, density: 2400, damping: 0.01 },
};

export const basinSite: Profile = {
  layers: [
    { id: 'lacustrine', thickness: 25, vs: 160, density: 1750, damping: 0.05 },
    { id: 'clay', thickness: 45, vs: 220, density: 1850, damping: 0.04 },
    { id: 'sand', thickness: 50, vs: 340, density: 1980, damping: 0.03 },
  ],
  rock: { vs: 1300, density: 2450, damping: 0.01 },
};

/**
 * Exact transfer function for the same stack on a RIGID base:
 *   H(w) = u_surface / u_base = 1 / M22(w)
 * (used to verify the finite-difference column solver).
 */
export function transferFunctionRigidBaseComplex(profile: Profile, freqs: number[]): { re: Float64Array; im: Float64Array } {
  const n = freqs.length;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const w = 2 * Math.PI * freqs[i];
    if (w < 1e-9) { re[i] = 1; continue; }
    let m11: Complex = { re: 1, im: 0 };
    let m12: Complex = { re: 0, im: 0 };
    let m21: Complex = { re: 0, im: 0 };
    let m22: Complex = { re: 1, im: 0 };
    for (const layer of profile.layers) {
      if (layer.thickness <= 0) continue;
      const vsC = complexVs(layer.vs, layer.damping);
      const mu = complexModulus(layer.vs, layer.density, layer.damping);
      const k = cDiv({ re: w, im: 0 }, vsC);
      const kh: Complex = { re: k.re * layer.thickness, im: k.im * layer.thickness };
      const c = { re: Math.cos(kh.re) * Math.cosh(kh.im), im: -Math.sin(kh.re) * Math.sinh(kh.im) };
      const s = { re: Math.sin(kh.re) * Math.cosh(kh.im), im: Math.cos(kh.re) * Math.sinh(kh.im) };
      const kMu = cMul(k, mu);
      const b: Complex = cDiv({ re: -s.re, im: -s.im }, kMu);
      const cc: Complex = cMul(kMu, s);
      const n11 = cAdd(cMul(m11, c), cMul(m12, cc));
      const n12 = cAdd(cMul(m11, b), cMul(m12, c));
      const n21 = cAdd(cMul(m21, c), cMul(m22, cc));
      const n22 = cAdd(cMul(m21, b), cMul(m22, c));
      m11 = n11; m12 = n12; m21 = n21; m22 = n22;
    }
    const h = cDiv({ re: 1, im: 0 }, m22);
    re[i] = h.re;
    im[i] = -h.im;
  }
  return { re, im };
}

export function transferFunctionRigidBase(profile: Profile, freqs: number[]): Float64Array {
  const out = new Float64Array(freqs.length);
  for (let i = 0; i < freqs.length; i++) {
    const w = 2 * Math.PI * freqs[i];
    if (w < 1e-9) { out[i] = 1; continue; }
    let m11: Complex = { re: 1, im: 0 };
    let m12: Complex = { re: 0, im: 0 };
    let m21: Complex = { re: 0, im: 0 };
    let m22: Complex = { re: 1, im: 0 };
    for (const layer of profile.layers) {
      if (layer.thickness <= 0) continue;
      const vsC = complexVs(layer.vs, layer.damping);
      const mu = complexModulus(layer.vs, layer.density, layer.damping);
      const k = cDiv({ re: w, im: 0 }, vsC);
      const kh: Complex = { re: k.re * layer.thickness, im: k.im * layer.thickness };
      const c = { re: Math.cos(kh.re) * Math.cosh(kh.im), im: -Math.sin(kh.re) * Math.sinh(kh.im) };
      const s = { re: Math.sin(kh.re) * Math.cosh(kh.im), im: Math.cos(kh.re) * Math.sinh(kh.im) };
      const kMu = cMul(k, mu);
      const b: Complex = cDiv({ re: -s.re, im: -s.im }, kMu);
      const cc: Complex = cMul(kMu, s);
      const n11 = cAdd(cMul(m11, c), cMul(m12, cc));
      const n12 = cAdd(cMul(m11, b), cMul(m12, c));
      const n21 = cAdd(cMul(m21, c), cMul(m22, cc));
      const n22 = cAdd(cMul(m21, b), cMul(m22, c));
      m11 = n11; m12 = n12; m21 = n21; m22 = n22;
    }
    out[i] = 1 / Math.hypot(m22.re, m22.im);
  }
  return out;
}

/**
 * Kelvin-Voigt viscoelastic modulus: mu*(w) = mu (1 + i w eta/mu).
 * eta is chosen so that the model has the requested damping ratio at
 * omegaRef, i.e. eta = 2 zeta mu / omegaRef. This is the damping model the
 * time-domain solver can represent exactly, so it is used for verification.
 */
export function kvModulus(vs: number, density: number, damping: number, w: number, omegaRef: number): Complex {
  const mu = density * vs * vs;
  const eta = (2 * damping * mu) / omegaRef;
  return { re: mu, im: w * eta };
}

/** Stack of layer matrices for a given modulus model. */
export function stackMatrix(
  profile: Profile,
  w: number,
  mod: (layer: Layer, w: number) => Complex,
): { m11: Complex; m12: Complex; m21: Complex; m22: Complex } {
  let m11: Complex = { re: 1, im: 0 };
  let m12: Complex = { re: 0, im: 0 };
  let m21: Complex = { re: 0, im: 0 };
  let m22: Complex = { re: 1, im: 0 };
  for (const layer of profile.layers) {
    if (layer.thickness <= 0) continue;
    const mu = mod(layer, w);
    const rho = layer.density;
    const k = { re: w * Math.sqrt(rho), im: 0 } as Complex; // w sqrt(rho) / sqrt(mu*)
    const sqrtMu = cSqrt(mu);
    const kk = cDiv(k, sqrtMu);
    const kh: Complex = { re: kk.re * layer.thickness, im: kk.im * layer.thickness };
    const c = { re: Math.cos(kh.re) * Math.cosh(kh.im), im: -Math.sin(kh.re) * Math.sinh(kh.im) };
    const sn = { re: Math.sin(kh.re) * Math.cosh(kh.im), im: Math.cos(kh.re) * Math.sinh(kh.im) };
    const kMu = cMul(kk, mu);
    const b: Complex = cDiv({ re: -sn.re, im: -sn.im }, kMu);
    const cc: Complex = cMul(kMu, sn);
    const n11 = cAdd(cMul(m11, c), cMul(m12, cc));
    const n12 = cAdd(cMul(m11, b), cMul(m12, c));
    const n21 = cAdd(cMul(m21, c), cMul(m22, cc));
    const n22 = cAdd(cMul(m21, b), cMul(m22, c));
    m11 = n11; m12 = n12; m21 = n21; m22 = n22;
  }
  return { m11, m12, m21, m22 };
}

export function cSqrt(z: Complex): Complex {
  const r = Math.hypot(z.re, z.im);
  const re = Math.sqrt(Math.max(0, (r + z.re) / 2));
  const im = Math.sign(z.im || 1) * Math.sqrt(Math.max(0, (r - z.re) / 2));
  return { re, im };
}

/** Exact rigid-base transfer function for the Kelvin-Voigt model. */
export function transferFunctionRigidBaseKV(profile: Profile, freqs: number[], omegaRef = 2 * Math.PI * 1.5): { re: Float64Array; im: Float64Array } {
  const n = freqs.length;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const w = 2 * Math.PI * freqs[i];
    if (w < 1e-9) { re[i] = 1; continue; }
    const { m22 } = stackMatrix(profile, w, (layer, ww) => kvModulus(layer.vs, layer.density, layer.damping, ww, omegaRef));
    const h = cDiv({ re: 1, im: 0 }, m22);
    re[i] = h.re;
    im[i] = -h.im;
  }
  return { re, im };
}
