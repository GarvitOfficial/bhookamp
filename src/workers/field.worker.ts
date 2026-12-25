// Runs the 2D SH wave field off the main thread and streams downsampled
// snapshots back so the timeline can be scrubbed.
import { buildField, stepField, snapshot, FieldOptions } from '../lib/fdtd';
import { ricker } from '../lib/motion';

export interface FieldRequest extends FieldOptions {
  frameEvery: number; // seconds of simulated time between snapshots
  downsample: number;
}

self.onmessage = (e: MessageEvent<FieldRequest>) => {
  const req = e.data;
  const st = buildField(req);
  const src = (t: number) => ricker((t % 2.2) - 0.4, req.sourceFreq) * req.amplitude;
  const frames: Float32Array[] = [];
  const stepPerFrame = Math.max(1, Math.round(req.frameEvery / st.dt));
  let maxAbs = 0;
  let lastPost = 0;

  const total = st.totalSteps;
  while (st.step < total) {
    const n = Math.min(stepPerFrame, total - st.step);
    stepField(st, n, src);
    let m = 0;
    for (let i = 0; i < st.u.length; i++) {
      const v = Math.abs(st.u[i]);
      if (v > m) m = v;
    }
    if (m > maxAbs) maxAbs = m;
    const snap = snapshot(st, req.downsample);
    frames.push(snap);
    const now = Date.now();
    if (now - lastPost > 60) {
      lastPost = now;
      (self as unknown as Worker).postMessage({
        type: 'progress',
        progress: st.step / total,
        frames: frames.splice(0, frames.length),
        maxAbs,
        dt: st.dt,
        nx: st.nx,
        nz: st.nz,
        frameEvery: req.frameEvery,
      });
    }
  }
  (self as unknown as Worker).postMessage({
    type: 'done',
    progress: 1,
    frames: frames.splice(0, frames.length),
    maxAbs,
    dt: st.dt,
    nx: st.nx,
    nz: st.nz,
    frameEvery: req.frameEvery,
  });
};
