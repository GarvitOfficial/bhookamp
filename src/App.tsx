import { useMemo, useState } from 'react';
import { alluviumSite, basinSite, rockSite, Profile, sitePeriod, soilDepth, transferFunction, logspace, spectralPeak } from './lib/profiles';
import { runScenario } from './lib/response';
import { runBuilding } from './lib/building';
import ProfileEditor from './components/ProfileEditor';
import FieldView, { BuildingSpec } from './components/FieldView';
import ResponseView from './components/ResponseView';
import RiskView from './components/RiskView';
import VerifyView from './components/VerifyView';
import Mascot from './components/Mascot';

type PresetId = 'alluvium' | 'basin' | 'rock';
type Tab = 'field' | 'response' | 'risk' | 'verify';

const PRESETS: Record<PresetId, Profile> = {
  alluvium: alluviumSite,
  basin: basinSite,
  rock: rockSite,
};

const clone = (p: Profile): Profile => ({
  layers: p.layers.map((l) => ({ ...l })),
  rock: { ...p.rock },
});

const DRIFT_LIMIT = 0.004; // IS 1893:2016, 0.4% of storey height

export default function App() {
  const [presetId, setPresetId] = useState<PresetId>('alluvium');
  const [profile, setProfile] = useState<Profile>(() => clone(alluviumSite));
  const [pga, setPga] = useState(0.1);
  const [fg, setFg] = useState(1.6);
  const [stories, setStories] = useState(9);
  const [damping, setDamping] = useState(0.05);
  const [tab, setTab] = useState<Tab>('field');

  const period = 0.1 * stories;
  const tp = sitePeriod(profile);
  const sitePeak = useMemo(() => {
    const f = logspace(0.1, 8, 400);
    return spectralPeak(f, transferFunction(profile, f).mag);
  }, [profile]);

  const scenario = useMemo(
    () =>
      runScenario({
        profile,
        pga,
        fg,
        zg: 0.55,
        seed: 11,
        duration: 20,
        dt: 0.01,
        building: { stories, storyHeight: 3.2, period, damping, massPerStory: 4e5 },
      }),
    [profile, pga, fg, stories, period, damping],
  );

  const buildings = useMemo<BuildingSpec[]>(() => {
    const heights = [4, 7, 11, 15];
    const xs = [0.22, 0.38, 0.6, 0.79];
    return heights.map((s, i) => {
      const res = runBuilding(
        { stories: s, storyHeight: 3.2, period: 0.1 * s, damping: 0.05, massPerStory: 4e5 },
        scenario.surfaceAccel,
        scenario.motion.dt,
      );
      return { stories: s, x: xs[i], roofDisp: res.storyDisp, dt: scenario.motion.dt };
    });
  }, [scenario]);

  const seismo = useMemo(() => {
    const sig = scenario.surfaceAccel;
    const n = 260;
    const stride = Math.max(1, Math.floor(sig.length / n));
    let max = 0;
    for (let i = 0; i < sig.length; i += stride) max = Math.max(max, Math.abs(sig[i]));
    const pts: string[] = [];
    for (let i = 0, k = 0; i < sig.length; i += stride, k++) {
      const x = (k / n) * 400;
      const y = 17 - (sig[i] / (max || 1)) * 14;
      pts.push(`${k === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [scenario]);

  const overLimit = scenario.building.peakDriftRatio > DRIFT_LIMIT;
  const resonant = Math.abs(period - 1 / sitePeak.f) / (1 / sitePeak.f) < 0.25;

  const setPreset = (id: string) => {
    const pid = id as PresetId;
    setPresetId(pid);
    setProfile(clone(PRESETS[pid]));
  };

  const tabs: Array<{ id: Tab; label: string; num: string }> = [
    { id: 'field', label: 'Wavefield', num: '01' },
    { id: 'response', label: 'Site response', num: '02' },
    { id: 'risk', label: 'Building risk', num: '03' },
    { id: 'verify', label: 'Verification', num: '04' },
  ];

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <h1>
            Bhookamp<em>.</em>
          </h1>
          <div className="tag">
            seismic site-response
            <br />
            laboratory
          </div>
        </div>
        <svg className="seismo" viewBox="0 0 400 34" preserveAspectRatio="none">
          <path d={seismo} fill="none" stroke="rgba(255,176,58,0.55)" strokeWidth="0.9" />
          <line x1="0" y1="17" x2="400" y2="17" stroke="rgba(232,230,225,0.12)" strokeWidth="0.6" />
        </svg>
        <div className="status-strip">
          <div className="status">
            <span className="k">site period</span>
            <span className="v">{(1 / sitePeak.f).toFixed(2)}<small> s</small></span>
          </div>
          <div className="status">
            <span className="k">amplification</span>
            <span className="v">{scenario.amplification.toFixed(2)}<small> ×</small></span>
          </div>
          <div className="status">
            <span className="k">building T</span>
            <span className="v">{period.toFixed(2)}<small> s</small></span>
          </div>
          <div className="status">
            <span className="k">this motion</span>
            <span className={`chip ${overLimit ? 'hazard' : resonant ? 'amber' : 'safe'}`} style={{ marginTop: 3 }}>
              {overLimit ? 'drift exceeded' : resonant ? 'near resonance' : 'within limit'}
            </span>
          </div>
        </div>
      </header>

      <div className="main">
        <aside className="sidebar">
          <ProfileEditor profile={profile} presetId={presetId} onPreset={setPreset} onChange={setProfile} />

          <div className="block">
            <div className="block-head">
              <h2>Shaking</h2>
              <span className="hint">rock outcrop</span>
            </div>
            <div className="slider">
              <div className="row">
                <span className="lab">peak acceleration</span>
                <span className="val">{pga.toFixed(2)} g</span>
              </div>
              <input data-testid="pga" type="range" min={0.05} max={0.45} step={0.01} value={pga} onChange={(e) => setPga(Number(e.target.value))} />
            </div>
            <div className="slider">
              <div className="row">
                <span className="lab">predominant frequency</span>
                <span className="val">{fg.toFixed(1)} Hz</span>
              </div>
              <input data-testid="fg" type="range" min={0.8} max={3.2} step={0.1} value={fg} onChange={(e) => setFg(Number(e.target.value))} />
            </div>
          </div>

          <div className="block">
            <div className="block-head">
              <h2>Building</h2>
              <span className="hint">shear frame</span>
            </div>
            <div className="slider">
              <div className="row">
                <span className="lab">storeys</span>
                <span className="val">{stories} · T {period.toFixed(2)} s</span>
              </div>
              <input data-testid="stories" type="range" min={2} max={20} step={1} value={stories} onChange={(e) => setStories(Number(e.target.value))} />
            </div>
            <div className="slider">
              <div className="row">
                <span className="lab">damping</span>
                <span className="val">{(damping * 100).toFixed(0)}%</span>
              </div>
              <input data-testid="damping" type="range" min={0.02} max={0.1} step={0.005} value={damping} onChange={(e) => setDamping(Number(e.target.value))} />
            </div>
          </div>

          <div className="block">
            <div className="block-head">
              <h2>Model</h2>
              <span className="hint">1D + 2D</span>
            </div>
            <p className="hint-text" style={{ margin: 0 }}>
              Vertically propagating SH waves through a layered column, buildings as lumped-mass shear
              frames. Drift limit {(DRIFT_LIMIT * 100).toFixed(1)}% of storey height (IS 1893:2016).
            </p>
          </div>
        </aside>

        <main className="stage">
          <nav className="tabs">
            {tabs.map((t) => (
              <button key={t.id} className="tab" data-active={tab === t.id} onClick={() => setTab(t.id)}>
                <span className="num">{t.num}</span>
                {t.label}
              </button>
            ))}
          </nav>
          <div className="view">
            {tab === 'field' && (
              <div className="stack fade-in">
                <FieldView
                  profile={profile}
                  geometry={presetId === 'basin' ? 'basin' : 'flat'}
                  buildings={buildings}
                  duration={9}
                />
                <div className="grid-3">
                  <div className="panel">
                    <div className="panel-body readout">
                      <span className="k">soil column</span>
                      <span className="v">{soilDepth(profile).toFixed(0)} <small>m</small></span>
                      <span className="sub">{profile.layers.length} layers · 4H/Vs = {tp.toFixed(2)} s · bedrock {profile.rock.vs} m/s</span>
                    </div>
                  </div>
                  <div className="panel">
                    <div className="panel-body readout">
                      <span className="k">surface pga</span>
                      <span className="v">{(scenario.peakSurfaceAccel / 9.80665).toFixed(2)} <small>g</small></span>
                      <span className="sub">{(scenario.amplification).toFixed(2)}× the rock input</span>
                    </div>
                  </div>
                  <div className="panel">
                    <div className="panel-body readout">
                      <span className="k">wave speed contrast</span>
                      <span className="v">
                        {(profile.rock.vs / Math.min(...profile.layers.map((l) => l.vs))).toFixed(1)} <small>×</small>
                      </span>
                      <span className="sub">softest soil vs bedrock</span>
                    </div>
                  </div>
                </div>
                <p className="hint-text" style={{ margin: '0 2px' }}>
                  The source sits in the bedrock and radiates upward. Watch the wavefront slow down as it
                  enters the soil, bounce between the layer interfaces, and, in the basin preset, get trapped
                  and focused by the curved bedrock — the part a 1-D column cannot reproduce.
                </p>
              </div>
            )}
            {tab === 'response' && <ResponseView profile={profile} scenario={scenario} stories={stories} period={period} />}
            {tab === 'risk' && (
              <RiskView profile={profile} pga={pga} stories={stories} scenario={scenario} limit={DRIFT_LIMIT} />
            )}
            {tab === 'verify' && <VerifyView profile={profile} />}
          </div>
        </main>
      </div>

      <footer className="logbar">
        <Mascot spinning />
        <span className="line"><span className="t">motion</span><span className="msg">{scenario.rockAccel.length} samples · {scenario.motion.dt.toFixed(3)} s · {(scenario.rockAccel.length * scenario.motion.dt).toFixed(1)} s</span></span>
        <span className="line"><span className="t">transfer</span><span className="msg">{scenario.cache.freqs.length} bins · {profile.layers.length} layers</span></span>
        <span className="line"><span className="t">building</span><span className="msg">{stories}F · T {period.toFixed(2)} s · ζ {(damping * 100).toFixed(0)}%</span></span>
        <span className="line" style={{ marginLeft: 'auto' }}><span className="msg">peak drift <b>{(scenario.building.peakDriftRatio * 100).toFixed(2)}%</b></span></span>
      </footer>
    </div>
  );
}
