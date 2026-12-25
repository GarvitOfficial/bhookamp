// Site response pipeline: rock outcrop motion -> surface motion through the
// exact complex transfer function, plus building response and Monte Carlo
// fragility. All linear, so the frequency-domain route is exact and fast.

import { Profile, transferFunction } from './profiles';
import { fft, ifft } from './fft';
import { Motion, synthesizeMotion } from './motion';
import { BuildingOptions, runBuilding } from './building';

export interface TransferCache {
  freqs: Float64Array;
  re: Float64Array;
  im: Float64Array;
  mag: Float64Array;
  n: number;
  dt: number;
}

/** Transfer function sampled at the FFT bin frequencies of an n-sample record. */
export function buildTransferCache(profile: Profile, n: number, dt: number): TransferCache {
  const half = n / 2;
  const freqs = new Float64Array(half);
  const list: number[] = [];
  for (let k = 0; k < half; k++) {
    freqs[k] = k / (n * dt);
    list.push(freqs[k]);
  }
  const tf = transferFunction(profile, list);
  return { freqs, re: tf.re, im: tf.im, mag: tf.mag, n, dt };
}

/** Surface acceleration = IFFT( FFT(rock) * H(f) ). */
export function surfaceMotion(cache: TransferCache, rock: Float64Array): Float64Array {
  const n = cache.n;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  re.set(rock.subarray(0, Math.min(rock.length, n)));
  fft(re, im);
  const half = n / 2;
  for (let k = 0; k < half; k++) {
    const hr = cache.re[k];
    const hi = cache.im[k];
    const ar = re[k];
    const ai = im[k];
    re[k] = ar * hr - ai * hi;
    im[k] = ar * hi + ai * hr;
    if (k > 0) {
      // conjugate symmetric partner
      re[n - k] = re[k];
      im[n - k] = -im[k];
    }
  }
  ifft(re, im);
  return re;
}

export interface ScenarioResult {
  motion: Motion;
  rockAccel: Float64Array;
  surfaceAccel: Float64Array;
  cache: TransferCache;
  building: ReturnType<typeof runBuilding>;
  amplification: number;
  peakSurfaceAccel: number;
}

export interface ScenarioInput {
  profile: Profile;
  pga: number;
  fg: number;
  zg: number;
  seed: number;
  duration: number;
  dt: number;
  building: BuildingOptions;
}

export function runScenario(input: ScenarioInput): ScenarioResult {
  const motion = synthesizeMotion({
    pga: input.pga,
    duration: input.duration,
    dt: input.dt,
    fg: input.fg,
    zg: input.zg,
    seed: input.seed,
  });
  const cache = buildTransferCache(input.profile, motion.accel.length, motion.dt);
  const surface = surfaceMotion(cache, motion.accel);
  const building = runBuilding(input.building, surface, motion.dt);
  let peakSurface = 0;
  let peakRock = 0;
  for (let i = 0; i < surface.length; i++) peakSurface = Math.max(peakSurface, Math.abs(surface[i]));
  for (let i = 0; i < motion.accel.length; i++) peakRock = Math.max(peakRock, Math.abs(motion.accel[i]));
  return {
    motion,
    rockAccel: motion.accel,
    surfaceAccel: surface,
    cache,
    building,
    amplification: peakRock > 0 ? peakSurface / peakRock : 0,
    peakSurfaceAccel: peakSurface,
  };
}

export interface FragilityPoint {
  stories: number;
  period: number;
  pExceed: number;
  medianDrift: number;
  p90Drift: number;
}

export interface FragilityOptions {
  profile: Profile;
  pga: number;
  limit: number;
  realizations: number;
  stories: number[];
  storyHeight: number;
  damping: number;
  massPerStory: number;
  duration: number;
  dt: number;
  seed: number;
}

/** Monte Carlo fragility: P(peak drift > limit) per building height. */
export function fragility(opts: FragilityOptions): FragilityPoint[] {
  const n = 1 << Math.round(Math.log2(Math.max(64, Math.round(opts.duration / opts.dt))));
  const dt = opts.duration / n;
  const out: FragilityPoint[] = [];

  // motions are shared across building heights (same shaking, different buildings)
  const motions: Float64Array[] = [];
  for (let r = 0; r < opts.realizations; r++) {
    const m = synthesizeMotion({
      pga: opts.pga,
      duration: opts.duration,
      dt,
      fg: 1.4 + 0.6 * (((opts.seed + r * 37) % 11) / 10),
      zg: 0.45 + 0.25 * (((opts.seed + r * 53) % 7) / 6),
      seed: opts.seed + r * 1013,
    });
    motions.push(m.accel);
  }
  const cache = buildTransferCache(opts.profile, n, dt);
  const surfaces = motions.map((m) => surfaceMotion(cache, m));

  for (const stories of opts.stories) {
    const period = 0.1 * stories;
    let exceed = 0;
    const drifts: number[] = [];
    for (let r = 0; r < opts.realizations; r++) {
      const res = runBuilding(
        {
          stories,
          storyHeight: opts.storyHeight,
          period,
          damping: opts.damping,
          massPerStory: opts.massPerStory,
        },
        surfaces[r],
        dt,
      );
      drifts.push(res.peakDriftRatio);
      if (res.peakDriftRatio > opts.limit) exceed++;
    }
    drifts.sort((a, b) => a - b);
    out.push({
      stories,
      period,
      pExceed: exceed / opts.realizations,
      medianDrift: drifts[Math.floor(drifts.length / 2)],
      p90Drift: drifts[Math.floor(drifts.length * 0.9)],
    });
  }
  return out;
}
