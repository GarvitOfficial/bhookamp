import { useEffect, useState } from 'react';
import Chart from './Chart';
import { Profile, transferFunctionRigidBaseKV } from '../lib/profiles';
import { verifySolver, closedFormChecks, VerificationResult, ClosedFormCheck } from '../lib/verify';

interface Props {
  profile: Profile;
}

export default function VerifyView({ profile }: Props) {
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [checks, setChecks] = useState<ClosedFormCheck[] | null>(null);

  useEffect(() => {
    setResult(null);
    setChecks(null);
    const id = setTimeout(() => {
      setChecks(closedFormChecks(profile));
      setResult(verifySolver(profile, 1));
    }, 40);
    return () => clearTimeout(id);
  }, [profile]);

  const exact = result ? transferFunctionRigidBaseKV(profile, result.points.map((p) => p.f)) : null;

  return (
    <div className="stack fade-in">
      <div className="grid-3">
        <div className="panel">
          <div className="panel-body readout">
            <span className="k">mean error vs exact</span>
            <span className={`v ${result && result.meanError < 0.06 ? 'safe' : ''}`}>
              {result ? `${(result.meanError * 100).toFixed(1)}` : '—'} <small>%</small>
            </span>
            <span className="sub">11 frequencies, 0.3–3.2 Hz</span>
          </div>
        </div>
        <div className="panel">
          <div className="panel-body readout">
            <span className="k">worst error</span>
            <span className="v">
              {result ? `${(result.maxError * 100).toFixed(1)}` : '—'} <small>%</small>
            </span>
            <span className="sub">sharpest resonance in the set</span>
          </div>
        </div>
        <div className="panel">
          <div className="panel-body readout">
            <span className="k">time step · CFL</span>
            <span className="v">
              {result ? (result.dt * 1000).toFixed(2) : '—'} <small>ms</small>
            </span>
            <span className="sub">courant number {result ? result.cfl.toFixed(2) : '—'}</span>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>Numerical solver vs exact solution</h3>
          <span className="meta">steady-state amplification, rigid-base column, dx = 1 m</span>
        </div>
        <div className="panel-body">
          {result && exact ? (
            <>
              <Chart
                height={220}
                width={900}
                xDomain={[0.2, 3.2]}
                yDomain={[0, Math.max(...result.points.map((p) => Math.max(p.measured, p.exact))) * 1.15]}
                series={[
                  {
                    points: result.points.map((p) => [p.f, p.exact] as [number, number]),
                    color: 'rgba(232,230,225,0.55)',
                    width: 1.4,
                    dash: '5 4',
                  },
                  { points: result.points.map((p) => [p.f, p.measured] as [number, number]), color: '#ffb03a', width: 1.8 },
                ]}
                xLabel="frequency (Hz)"
                yLabel="amplification"
              />
              <div className="row" style={{ gap: 18, marginTop: 6 }}>
                <span className="legend"><span><i style={{ background: 'rgba(232,230,225,0.55)' }} />exact</span></span>
                <span className="legend"><span><i style={{ background: '#ffb03a' }} />finite difference</span></span>
              </div>
              <div style={{ maxHeight: 190, overflow: 'auto', marginTop: 10 }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>f (Hz)</th>
                    <th style={{ textAlign: 'right' }}>measured</th>
                    <th style={{ textAlign: 'right' }}>exact</th>
                    <th style={{ textAlign: 'right' }}>error</th>
                  </tr>
                </thead>
                <tbody>
                  {result.points.map((p) => (
                    <tr key={p.f}>
                      <td>{p.f.toFixed(2)}</td>
                      <td className="num">{p.measured.toFixed(3)}</td>
                      <td className="num">{p.exact.toFixed(3)}</td>
                      <td className="num" style={{ color: p.error < 0.06 ? 'var(--safe)' : 'var(--amber)' }}>
                        {(p.error * 100).toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </>
          ) : (
            <div className="center" style={{ height: 220, gap: 14 }}>
              <div className="spinner" />
              <span className="mono tiny muted">running the solver against closed form…</span>
            </div>
          )}
        </div>
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-head">
            <h3>Stability: the CFL limit</h3>
            <span className="meta">same case, two time steps</span>
          </div>
          <div className="panel-body">
            {result ? (
              <>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                  <span className="tiny muted">stable · dt = {(result.dt * 1000).toFixed(2)} ms</span>
                  <span className="mono safe">peak |u| {result.stableMax.toExponential(1)}</span>
                </div>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                  <span className="tiny muted">past the limit · dt = {(result.unstableDt * 1000).toFixed(2)} ms</span>
                  <span className="mono hazard">
                    {Number.isFinite(result.unstableMax) ? `peak |u| ${result.unstableMax.toExponential(1)}` : 'diverged to NaN'}
                  </span>
                </div>
                <p className="hint-text" style={{ margin: 0 }}>
                  An explicit wave solver only holds together while the time step is small enough for the
                  fastest wave to cross one cell: dt &lt; dx/(Vs√2). Push past it and the field diverges
                  within a second, which is exactly what the second run shows.
                </p>
              </>
            ) : (
              <div className="hint-text">waiting…</div>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h3>Closed-form checks</h3>
            <span className="meta">analytic limits</span>
          </div>
          <div className="panel-body">
            {checks ? (
              <table className="data">
                <tbody>
                  {checks.map((c) => (
                    <tr key={c.name}>
                      <td style={{ whiteSpace: 'normal', maxWidth: 190 }}>
                        <span style={{ color: 'var(--text)' }}>{c.name}</span>
                        <div className="tiny muted" style={{ marginTop: 2 }}>{c.statement}</div>
                      </td>
                      <td style={{ whiteSpace: 'normal' }}>
                        <div className="tiny muted">expected {c.expected}</div>
                        <div className="tiny" style={{ color: 'var(--text)' }}>got {c.computed}</div>
                      </td>
                      <td className={c.pass ? 'pass' : 'fail'} style={{ textAlign: 'right' }}>{c.pass ? 'pass' : 'fail'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="hint-text">waiting…</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
