import { Layer, Profile, sitePeriod, soilDepth } from '../lib/profiles';

const LAYER_COLORS = ['#ffb03a', '#e8892b', '#c9741f', '#a05f1a'];

interface Props {
  profile: Profile;
  presetId: string;
  onPreset: (id: string) => void;
  onChange: (p: Profile) => void;
}

export default function ProfileEditor({ profile, presetId, onPreset, onChange }: Props) {
  const update = (i: number, key: keyof Layer, value: number) => {
    const layers = profile.layers.map((l, j) => (j === i ? { ...l, [key]: value } : l));
    onChange({ ...profile, layers });
  };

  const tp = sitePeriod(profile);
  const depth = soilDepth(profile);

  return (
    <>
      <div className="block">
        <div className="block-head">
          <h2>Site</h2>
          <span className="hint">presets</span>
        </div>
        <div className="presets">
          <button className="preset" data-active={presetId === 'alluvium'} onClick={() => onPreset('alluvium')}>
            <span className="name">Alluvial plain</span>
            <span className="sub">Delhi-like</span>
          </button>
          <button className="preset" data-active={presetId === 'basin'} onClick={() => onPreset('basin')}>
            <span className="name">Sedimentary basin</span>
            <span className="sub">deep lens</span>
          </button>
          <button className="preset" data-active={presetId === 'rock'} onClick={() => onPreset('rock')}>
            <span className="name">Rock reference</span>
            <span className="sub">control site</span>
          </button>
        </div>
      </div>

      <div className="block">
        <div className="block-head">
          <h2>Soil column</h2>
          <span className="hint">{depth.toFixed(0)} m · T {tp.toFixed(2)} s</span>
        </div>
        <div className="layer-table">
          <div className="layer-row head">
            <span>layer</span>
            <span>h m</span>
            <span>Vs</span>
            <span>ζ%</span>
          </div>
          {profile.layers.map((l, i) => (
            <div className="layer-row" key={l.id}>
              <span>
                <i className="swatch" style={{ background: LAYER_COLORS[i % LAYER_COLORS.length] }} />
                {l.id}
              </span>
              <input
                type="number"
                value={l.thickness}
                min={2}
                max={200}
                step={2}
                onChange={(e) => update(i, 'thickness', Math.max(1, Number(e.target.value)))}
              />
              <input
                type="number"
                value={l.vs}
                min={80}
                max={900}
                step={10}
                onChange={(e) => update(i, 'vs', Math.max(60, Number(e.target.value)))}
              />
              <input
                type="number"
                value={+(l.damping * 100).toFixed(1)}
                min={0}
                max={15}
                step={0.5}
                onChange={(e) => update(i, 'damping', Math.max(0, Number(e.target.value) / 100))}
              />
            </div>
          ))}
          <div className="layer-row rock">
            <span>
              <i className="swatch" style={{ background: '#7f9bff' }} />
              bedrock
            </span>
            <span>∞</span>
            <span>{profile.rock.vs}</span>
            <span>{(profile.rock.damping * 100).toFixed(1)}</span>
          </div>
        </div>
        <p className="hint-text" style={{ marginTop: 8 }}>
          Thicknesses and shear velocities are editable. Everything downstream recomputes from them.
        </p>
      </div>
    </>
  );
}
