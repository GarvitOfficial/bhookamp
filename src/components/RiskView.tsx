import { useEffect, useState } from 'react';
import Chart from './Chart';
import { Profile } from '../lib/profiles';
import { fragility, FragilityPoint, ScenarioResult } from '../lib/response';

interface Props {
  profile: Profile;
  pga: number;
  stories: number;
  scenario: ScenarioResult;
  limit: number;
}

const STORY_RANGE = Array.from({ length: 19 }, (_, i) => i + 2);

export default function RiskView({ profile, pga, stories, scenario, limit }: Props) {
  const [points, setPoints] = useState<FragilityPoint[] | null>(null);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    setBusy(true);
    const id = setTimeout(() => {
      const res = fragility({
        profile,
        pga,
        limit,
        realizations: 6,
        stories: STORY_RANGE,
        storyHeight: 3.2,
        damping: 0.05,
        massPerStory: 4e5,
        duration: 20,
        dt: 0.01,
        seed: 21,
      });
      setPoints(res);
      setBusy(false);
    }, 30);
    return () => clearTimeout(id);
  }, [profile, pga, limit]);

  const current = points?.find((p) => p.stories === stories);
  const drift = scenario.building.driftRatio;
  const maxDrift = Math.max(limit * 1.4, ...Array.from(drift));

  return (
    <div className="stack fade-in">
      <div className="grid-3">
        <div className="panel">
          <div className="panel-body readout">
            <span className="k">drift · {stories}F · this motion</span>
            <span className={`v ${scenario.building.peakDriftRatio > limit ? 'hazard' : 'safe'}`}>
              {(scenario.building.peakDriftRatio * 100).toFixed(2)} <small>%</small>
            </span>
            <span className="sub">limit {(limit * 100).toFixed(1)}% of storey height</span>
          </div>
        </div>
        <div className="panel">
          <div className="panel-body readout">
            <span className="k">P(exceed) · 6 motions</span>
            <span className={`v ${current && current.pExceed > 0.5 ? 'hazard' : 'safe'}`}>
              {current ? `${(current.pExceed * 100).toFixed(0)}` : '—'} <small>%</small>
            </span>
            <span className="sub">median drift {current ? `${(current.medianDrift * 100).toFixed(2)}%` : '—'} at {pga.toFixed(2)} g rock</span>
          </div>
        </div>
        <div className="panel">
          <div className="panel-body readout">
            <span className="k">roof displacement</span>
            <span className="v">
              {(scenario.building.peakRoofDisp * 1000).toFixed(0)} <small>mm</small>
            </span>
            <span className="sub">peak over {stories} storeys</span>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>Fragility — P(peak drift &gt; {(limit * 100).toFixed(1)}%) by building height</h3>
          <span className="meta">{busy ? 'running monte carlo…' : `${STORY_RANGE.length} heights × 6 motions`}</span>
        </div>
        <div className="panel-body" style={{ paddingBottom: 6 }}>
          {points ? (
            <Chart
              height={250}
              width={900}
              xDomain={[2, 20]}
              yDomain={[0, 1]}
              series={[
                {
                  points: points.map((p) => [p.stories, p.pExceed] as [number, number]),
                  color: '#ffb03a',
                  width: 1.8,
                  fill: 'rgba(255,176,58,0.10)',
                },
              ]}
              vLines={[{ x: stories, color: 'rgba(255,77,61,0.8)', label: `${stories}F`, dash: '2 3' }]}
              hLines={[{ y: 0.5, color: 'rgba(232,230,225,0.3)', label: '50%', dash: '2 5' }]}
              xLabel="number of storeys"
              yLabel="P(exceed)"
            />
          ) : (
            <div className="center" style={{ height: 250 }}>
              <div className="spinner" />
            </div>
          )}
        </div>
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-head">
            <h3>Storey drift · this motion</h3>
            <span className="meta">{(limit * 100).toFixed(1)}% limit</span>
          </div>
          <div className="panel-body">
            <div className="col" style={{ gap: 5 }}>
              {Array.from(drift)
                .map((d, i) => ({ d, i }))
                .reverse()
                .map(({ d, i }) => (
                  <div key={i} className="row" style={{ gap: 8 }}>
                    <span className="mono tiny muted" style={{ width: 18, textAlign: 'right' }}>{i + 1}</span>
                    <div style={{ flex: 1, height: 9, background: 'rgba(255,255,255,0.045)', position: 'relative' }}>
                      <div
                        style={{
                          width: `${Math.min(100, (d / maxDrift) * 100)}%`,
                          height: 9,
                          background: d > limit ? 'var(--hazard)' : 'rgba(255,176,58,0.75)',
                        }}
                      />
                      <div
                        style={{
                          position: 'absolute',
                          left: `${Math.min(100, (limit / maxDrift) * 100)}%`,
                          top: -2,
                          bottom: -2,
                          width: 1,
                          background: 'rgba(232,230,225,0.45)',
                        }}
                      />
                    </div>
                    <span className="mono tiny" style={{ width: 52, textAlign: 'right', color: d > limit ? 'var(--hazard)' : 'var(--muted)' }}>
                      {(d * 100).toFixed(2)}%
                    </span>
                  </div>
                ))}
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h3>Height table</h3>
            <span className="meta">median / p90 drift</span>
          </div>
          <div className="panel-body" style={{ maxHeight: 320, overflow: 'auto' }}>
            <table className="data">
              <thead>
                <tr>
                  <th>storeys</th>
                  <th>T (s)</th>
                  <th style={{ textAlign: 'right' }}>median</th>
                  <th style={{ textAlign: 'right' }}>p90</th>
                  <th style={{ textAlign: 'right' }}>P&gt;lim</th>
                </tr>
              </thead>
              <tbody>
                {(points ?? []).map((p) => (
                  <tr key={p.stories} style={p.stories === stories ? { background: 'rgba(255,176,58,0.07)' } : undefined}>
                    <td>{p.stories}</td>
                    <td>{p.period.toFixed(2)}</td>
                    <td className="num">{(p.medianDrift * 100).toFixed(2)}%</td>
                    <td className="num">{(p.p90Drift * 100).toFixed(2)}%</td>
                    <td className="num" style={{ color: p.pExceed > 0.5 ? 'var(--hazard)' : p.pExceed > 0 ? 'var(--amber)' : 'var(--safe)' }}>
                      {(p.pExceed * 100).toFixed(0)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
