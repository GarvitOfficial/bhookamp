import { useEffect, useMemo, useRef, useState } from 'react';
import { Profile, soilDepth } from '../lib/profiles';
import FieldWorker from '../workers/field.worker?worker&inline';
import type { FieldRequest } from '../workers/field.worker';

export interface BuildingSpec {
  stories: number;
  x: number; // fraction of width
  roofDisp: Float64Array;
  dt: number;
}

interface Props {
  profile: Profile;
  geometry: 'flat' | 'basin';
  buildings: BuildingSpec[];
  duration: number;
}

const SIM_W = 1200;
const SIM_D = 420;
const DX = 4;
const CANVAS_W = 1000;
const MARGIN_TOP = 96;
const FIELD_H = Math.round((CANVAS_W * SIM_D) / SIM_W);
const CANVAS_H = MARGIN_TOP + FIELD_H;

const RAMP: Array<[number, [number, number, number]]> = [
  [-1.0, [26, 52, 122]],
  [-0.45, [38, 86, 168]],
  [-0.08, [10, 14, 26]],
  [0.0, [8, 9, 12]],
  [0.08, [120, 66, 18]],
  [0.45, [255, 176, 58]],
  [1.0, [255, 246, 224]],
];

function colorFor(v: number, out: Uint8ClampedArray, o: number) {
  let a = RAMP[0];
  let b = RAMP[RAMP.length - 1];
  for (let i = 0; i < RAMP.length - 1; i++) {
    if (v >= RAMP[i][0] && v <= RAMP[i + 1][0]) {
      a = RAMP[i];
      b = RAMP[i + 1];
      break;
    }
  }
  const t = Math.min(1, Math.max(0, (v - a[0]) / (b[0] - a[0] || 1)));
  out[o] = a[1][0] + (b[1][0] - a[1][0]) * t;
  out[o + 1] = a[1][1] + (b[1][1] - a[1][1]) * t;
  out[o + 2] = a[1][2] + (b[1][2] - a[1][2]) * t;
  out[o + 3] = 255;
}

export default function FieldView({ profile, geometry, buildings, duration }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offRef = useRef<HTMLCanvasElement | null>(null);
  const framesRef = useRef<Float32Array[]>([]);
  const [frameCount, setFrameCount] = useState(0);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const [running, setRunning] = useState(true);
  const [maxAbs, setMaxAbs] = useState(1);
  const [dims, setDims] = useState({ w: 120, h: 42 });

  const soilH = useMemo(() => soilDepth(profile), [profile]);

  useEffect(() => {
    framesRef.current = [];
    setFrameCount(0);
    setIndex(0);
    setProgress(0);
    setRunning(true);
    setPlaying(true);

    const req: FieldRequest = {
      profile,
      geometry,
      width: SIM_W,
      depth: SIM_D,
      dx: DX,
      duration,
      sourceX: SIM_W * 0.5,
      sourceZ: SIM_D * 0.72,
      sourceFreq: 2.1,
      amplitude: 6e4,
      frameEvery: 0.05,
      downsample: 2,
    };
    const worker = new FieldWorker();
    worker.onmessage = (e) => {
      const d = e.data;
      framesRef.current.push(...d.frames);
      setFrameCount(framesRef.current.length);
      setProgress(d.progress);
      if (d.maxAbs) setMaxAbs(d.maxAbs);
      setDims({ w: Math.floor(d.nx / 2), h: Math.floor(d.nz / 2) });
      if (d.type === 'done') setRunning(false);
    };
    worker.postMessage(req);
    return () => worker.terminate();
  }, [profile, geometry, duration]);

  // playback
  useEffect(() => {
    if (!playing || frameCount === 0) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      if (now - last > 46) {
        last = now;
        setIndex((i) => {
          if (i >= framesRef.current.length - 1) {
            return running ? i : 0;
          }
          return i + 1;
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, frameCount, running]);

  // draw
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = CANVAS_W * dpr;
    canvas.height = CANVAS_H * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    const sx = (xMeters: number) => (xMeters / SIM_W) * CANVAS_W;
    const sy = (zMeters: number) => MARGIN_TOP + (zMeters / SIM_D) * FIELD_H;

    // background
    ctx.fillStyle = '#06070b';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.fillStyle = 'rgba(255,255,255,0.02)';
    ctx.fillRect(0, 0, CANVAS_W, MARGIN_TOP);

    // wavefield
    const frame = framesRef.current[index];
    if (frame && frame.length === dims.w * dims.h) {
      let off = offRef.current;
      if (!off) {
        off = document.createElement('canvas');
        offRef.current = off;
      }
      if (off.width !== dims.w || off.height !== dims.h) {
        off.width = dims.w;
        off.height = dims.h;
      }
      const octx = off.getContext('2d');
      if (octx) {
        const img = octx.createImageData(dims.w, dims.h);
        // amplitudes span two orders of magnitude (1/sqrt(r) decay plus the
        // surface doubling); a global scale with a 0.4 gamma keeps the faint
        // rock waves visible without washing out the surface
        const scale = 1 / (maxAbs || 1);
        for (let i = 0; i < frame.length; i++) {
          const raw = Math.min(1, Math.abs(frame[i] * scale));
          // quantise to bands: reads like a seismic section instead of a blur
          const v = Math.sign(frame[i]) * Math.pow(raw, 0.42);
          colorFor(Math.round(v * 5) / 5, img.data, i * 4);
        }
        octx.putImageData(img, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.globalAlpha = 0.96;
        ctx.drawImage(off, 0, MARGIN_TOP, CANVAS_W, FIELD_H);
        ctx.globalAlpha = 1;
      }
    }

    // depth grid
    ctx.strokeStyle = 'rgba(232,230,225,0.05)';
    ctx.lineWidth = 1;
    ctx.font = '9px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(232,230,225,0.28)';
    for (let z = 0; z <= SIM_D; z += 60) {
      ctx.beginPath();
      ctx.moveTo(0, sy(z));
      ctx.lineTo(CANVAS_W, sy(z));
      ctx.stroke();
      ctx.fillText(`${z} m`, 6, sy(z) - 4);
    }

    // layer boundaries
    const depths: number[] = [];
    let acc = 0;
    for (const l of profile.layers) {
      acc += l.thickness;
      depths.push(acc / soilH);
    }
    for (let k = 0; k < depths.length - 1; k++) {
      ctx.beginPath();
      for (let px = 0; px <= CANVAS_W; px += 6) {
        const xm = (px / CANVAS_W) * SIM_W;
        const localH = localInterface(xm, soilH, geometry);
        const z = depths[k] * localH;
        if (px === 0) ctx.moveTo(px, sy(z));
        else ctx.lineTo(px, sy(z));
      }
      ctx.strokeStyle = 'rgba(255,176,58,0.22)';
      ctx.setLineDash([3, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // bedrock interface
    ctx.beginPath();
    for (let px = 0; px <= CANVAS_W; px += 4) {
      const xm = (px / CANVAS_W) * SIM_W;
      const z = localInterface(xm, soilH, geometry);
      if (px === 0) ctx.moveTo(px, sy(z));
      else ctx.lineTo(px, sy(z));
    }
    ctx.strokeStyle = 'rgba(127,155,255,0.75)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.fillStyle = 'rgba(127,155,255,0.7)';
    ctx.font = '9.5px "JetBrains Mono", monospace';
    const labelX = geometry === 'basin' ? CANVAS_W * 0.5 : CANVAS_W - 92;
    ctx.fillText('BEDROCK', labelX, sy(localInterface((labelX / CANVAS_W) * SIM_W, soilH, geometry)) + 13);

    // ground line
    ctx.beginPath();
    ctx.moveTo(0, MARGIN_TOP + 0.5);
    ctx.lineTo(CANVAS_W, MARGIN_TOP + 0.5);
    ctx.strokeStyle = 'rgba(232,230,225,0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.lineWidth = 1;

    // source
    const t = index * 0.05;
    const pulse = Math.max(0, 1 - ((t * 2.2) % 1));
    const srcX = sx(SIM_W * 0.5);
    const srcY = sy(SIM_D * 0.72);
    ctx.beginPath();
    ctx.arc(srcX, srcY, 4 + pulse * 26, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,176,58,${0.45 * pulse})`;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(srcX, srcY, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffb03a';
    ctx.fill();

    // buildings
    let peakRoof = 1e-6;
    for (const b of buildings) for (let i = 0; i < b.roofDisp.length; i++) peakRoof = Math.max(peakRoof, Math.abs(b.roofDisp[i]));
    const swayPxPerM = 20 / peakRoof;
    for (const b of buildings) {
      const tIndex = Math.min(b.roofDisp.length - 1, Math.round(t / b.dt));
      const sway = b.roofDisp[tIndex] * swayPxPerM;
      const baseX = sx(b.x * SIM_W);
      const wPx = 30;
      const hPx = Math.min(MARGIN_TOP - 16, (b.stories * 3.2) / SIM_D * FIELD_H * 2.1);
      const floors = Math.max(2, b.stories);
      ctx.beginPath();
      ctx.moveTo(baseX - wPx / 2, MARGIN_TOP);
      ctx.lineTo(baseX + wPx / 2, MARGIN_TOP);
      ctx.lineTo(baseX + wPx / 2 + sway, MARGIN_TOP - hPx);
      ctx.lineTo(baseX - wPx / 2 + sway, MARGIN_TOP - hPx);
      ctx.closePath();
      const risky = Math.abs(sway) > 14;
      ctx.fillStyle = risky ? 'rgba(255,77,61,0.16)' : 'rgba(232,230,225,0.10)';
      ctx.fill();
      ctx.strokeStyle = risky ? 'rgba(255,77,61,0.85)' : 'rgba(232,230,225,0.55)';
      ctx.stroke();
      ctx.beginPath();
      for (let f = 1; f < floors; f++) {
        const y = MARGIN_TOP - (hPx * f) / floors;
        const off = (sway * f) / floors;
        ctx.moveTo(baseX - wPx / 2 + off, y);
        ctx.lineTo(baseX + wPx / 2 + off, y);
      }
      ctx.strokeStyle = risky ? 'rgba(255,77,61,0.35)' : 'rgba(232,230,225,0.18)';
      ctx.stroke();
      ctx.fillStyle = risky ? 'rgba(255,77,61,0.9)' : 'rgba(232,230,225,0.55)';
      ctx.font = '9px "JetBrains Mono", monospace';
      ctx.fillText(`${b.stories}F`, baseX - 8, MARGIN_TOP - hPx - 6);
    }

    // vignette + frame
    const grad = ctx.createLinearGradient(0, MARGIN_TOP, 0, CANVAS_H);
    grad.addColorStop(0, 'rgba(6,7,11,0)');
    grad.addColorStop(1, 'rgba(6,7,11,0.5)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, MARGIN_TOP, CANVAS_W, FIELD_H);
  }, [index, frameCount, maxAbs, dims, profile, geometry, buildings, soilH]);

  const total = Math.max(1, Math.round(duration / 0.05));

  return (
    <div className="field-wrap">
      <canvas ref={canvasRef} className="field-canvas" style={{ aspectRatio: `${CANVAS_W} / ${CANVAS_H}` }} />
      {running && (
        <div
          style={{
            position: 'absolute', left: 0, right: 0, top: 0, padding: '6px 10px',
            display: 'flex', alignItems: 'center', gap: 10,
            background: 'linear-gradient(180deg, rgba(6,7,11,0.9), transparent)',
          }}
        >
          <span className="chip amber">solving 2D field</span>
          <div style={{ flex: 1, height: 2, background: 'rgba(255,255,255,0.1)' }}>
            <div style={{ width: `${progress * 100}%`, height: 2, background: 'var(--amber)', transition: 'width 120ms linear' }} />
          </div>
          <span className="tiny mono muted">{(progress * 100).toFixed(0)}%</span>
        </div>
      )}
      <div className="transport">
        <button onClick={() => setPlaying((p) => !p)}>{playing ? 'pause' : 'play'}</button>
        <input
          data-testid="timeline"
          type="range"
          min={0}
          max={Math.max(0, frameCount - 1)}
          value={Math.min(index, Math.max(0, frameCount - 1))}
          onChange={(e) => {
            setPlaying(false);
            setIndex(Number(e.target.value));
          }}
        />
        <span className="timecode">
          t {(index * 0.05).toFixed(2)} s / {((frameCount - 1) * 0.05).toFixed(1)} s
        </span>
      </div>
      <div className="transport" style={{ borderTop: '1px solid var(--line)', background: 'transparent' }}>
        <span className="legend">
          <span><i style={{ background: 'linear-gradient(90deg,#1a347a,#ffb03a,#fff6e0)' }} />SH displacement</span>
          <span><i style={{ background: '#7f9bff' }} />bedrock</span>
          <span><i style={{ background: 'rgba(232,230,225,0.5)' }} />buildings · sway scaled to peak</span>
        </span>
        <span className="tiny mono muted" style={{ marginLeft: 'auto' }}>
          {total} frames · grid {SIM_W / DX}×{SIM_D / DX}
        </span>
      </div>
    </div>
  );
}

function localInterface(xMeters: number, soilH: number, geometry: 'flat' | 'basin'): number {
  if (geometry === 'flat') return soilH;
  const sigma = SIM_W * 0.22;
  const lens = Math.exp(-((xMeters - SIM_W * 0.5) ** 2) / (2 * sigma * sigma));
  return soilH * (0.18 + 0.82 * lens);
}
