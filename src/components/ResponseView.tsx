import { useMemo } from 'react';
import Chart from './Chart';
import { Profile, transferFunction, logspace, sitePeriod, spectralPeak } from '../lib/profiles';
import { ScenarioResult } from '../lib/response';
import { fourierAmplitude } from '../lib/motion';

interface Props {
  profile: Profile;
  scenario: ScenarioResult;
  stories: number;
  period: number;
}

export default function ResponseView({ profile, scenario, stories, period }: Props) {
  const freqs = useMemo(() => logspace(0.05, 20, 340), []);
  const tf = useMemo(() => transferFunction(profile, freqs), [profile, freqs]);
  const tp = sitePeriod(profile);
  const peak = spectralPeak(freqs, tf.mag);

  const tfPoints = useMemo<Array<[number, number]>>(
    () => freqs.map((f, i) => [f, tf.mag[i]] as [number, number]),
    [freqs, tf],
  );

  const rockSpec = useMemo(() => fourierAmplitude(scenario.rockAccel, scenario.motion.dt), [scenario]);
  const surfSpec = useMemo(() => fourierAmplitude(scenario.surfaceAccel, scenario.motion.dt), [scenario]);

  const specPoints = (spec: { freqs: Float64Array; amp: Float64Array }) =>
    Array.from(spec.freqs)
      .map((f, i) => [f, spec.amp[i]] as [number, number])
      .filter((p) => p[0] >= 0.1 && p[0] <= 12);

  const tracePoints = (sig: Float64Array, dt: number) => {
    const out: Array<[number, number]> = [];
    const stride = Math.max(1, Math.floor(sig.length / 700));
    for (let i = 0; i < sig.length; i += stride) out.push([i * dt, sig[i] / 9.80665]);
    return out;
  };

  const tMax = Math.min(20, scenario.rockAccel.length * scenario.motion.dt);
  const gMax = Math.max(
    ...Array.from(scenario.rockAccel).map((v) => Math.abs(v / 9.80665)),
    ...Array.from(scenario.surfaceAccel).map((v) => Math.abs(v / 9.80665)),
  );

  const ampY = Math.max(...Array.from(surfSpec.amp), ...Array.from(rockSpec.amp)) * 1.12;

  return (
    <div className="stack fade-in">
      <div className="grid-3">
        <div className="panel">
          <div className="panel-body readout">
            <span className="k">site period</span>
            <span className="v">
              {(1 / peak.f).toFixed(2)} <small>s</small>
            </span>
            <span className="sub">from the resonance peak at {peak.f.toFixed(2)} Hz · 4H/Vs = {tp.toFixed(2)} s</span>
          </div>
        </div>
        <div className="panel">
          <div className="panel-body readout">
            <span className="k">peak amplification</span>
            <span className="v">
              {peak.amp.toFixed(2)} <small>×</small>
            </span>
            <span className="sub">at {peak.f.toFixed(2)} Hz, vs rock outcrop</span>
          </div>
        </div>
        <div className="panel">
          <div className="panel-body readout">
            <span className="k">surface pga</span>
            <span className="v">
              {(scenario.peakSurfaceAccel / 9.80665).toFixed(2)} <small>g</small>
            </span>
            <span className="sub">
              from {(scenario.amplification).toFixed(2)}× the {(scenario.motion.pga).toFixed(2)} g rock motion
            </span>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>Transfer function |H(f)| — surface / rock outcrop</h3>
          <span className="meta">haskell-thomson, complex modulus</span>
        </div>
        <div className="panel-body" style={{ paddingBottom: 6 }}>
          <Chart
            height={240}
            width={900}
            xDomain={[0.08, 20]}
            yDomain={[0, Math.max(3, peak.amp * 1.15)]}
            logX
            series={[{ points: tfPoints, color: '#ffb03a', width: 1.7, fill: 'rgba(255,176,58,0.07)' }]}
            vLines={[
              { x: peak.f, color: 'rgba(232,230,225,0.45)', label: `resonance ${peak.f.toFixed(2)} Hz` },
              { x: 1 / period, color: 'rgba(255,77,61,0.8)', label: `building ${(1 / period).toFixed(2)} Hz`, dash: '2 3' },
            ]}
            xLabel="frequency (Hz)"
            yLabel="amplification"
          />
        </div>
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-head">
            <h3>Ground motion</h3>
            <span className="meta">rock vs surface, g</span>
          </div>
          <div className="panel-body" style={{ paddingBottom: 4 }}>
            <Chart
              height={180}
              width={440}
              xDomain={[0, tMax]}
              yDomain={[-gMax * 1.1, gMax * 1.1]}
              series={[
                { points: tracePoints(scenario.surfaceAccel, scenario.motion.dt), color: '#ffb03a', width: 1 },
                { points: tracePoints(scenario.rockAccel, scenario.motion.dt), color: 'rgba(127,155,255,0.75)', width: 0.9 },
              ]}
              xLabel="time (s)"
              compact
            />
          </div>
        </div>
        <div className="panel">
          <div className="panel-head">
            <h3>Fourier amplitude</h3>
            <span className="meta">surface vs rock</span>
          </div>
          <div className="panel-body" style={{ paddingBottom: 4 }}>
            <Chart
              height={180}
              width={440}
              xDomain={[0.1, 12]}
              yDomain={[0, ampY]}
              logX
              series={[
                { points: specPoints(surfSpec), color: '#ffb03a', width: 1.1 },
                { points: specPoints(rockSpec), color: 'rgba(127,155,255,0.75)', width: 1 },
              ]}
              xLabel="frequency (Hz)"
              compact
            />
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-body" style={{ display: 'flex', gap: 26, alignItems: 'flex-start' }}>
          <div className="readout" style={{ minWidth: 150 }}>
            <span className="k">building</span>
            <span className="v">
              {stories} <small>storeys</small>
            </span>
            <span className="sub">T = {period.toFixed(2)} s</span>
          </div>
          <p className="hint-text" style={{ margin: 0, maxWidth: 620 }}>
            The surface spectrum is the rock spectrum multiplied by |H(f)|: the ground filters the shaking,
            amplifying the band around the site period and stripping the rest. A building whose own period
            lands in that band gets both effects at once.
          </p>
        </div>
      </div>
    </div>
  );
}
