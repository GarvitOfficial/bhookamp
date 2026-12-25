import { ReactNode } from 'react';
import { niceTicks, logTicks } from '../lib/format';

export interface Series {
  points: Array<[number, number]>;
  color: string;
  width?: number;
  dash?: string;
  fill?: string;
  opacity?: number;
}

interface Props {
  height: number;
  width?: number;
  xDomain: [number, number];
  yDomain: [number, number];
  series: Series[];
  xLabel?: string;
  yLabel?: string;
  logX?: boolean;
  hLines?: Array<{ y: number; color: string; label?: string; dash?: string }>;
  vLines?: Array<{ x: number; color: string; label?: string; dash?: string }>;
  bands?: Array<{ x0: number; x1: number; color: string }>;
  children?: ReactNode;
  yTicks?: number;
  xTicks?: number;
  compact?: boolean;
}

export default function Chart(p: Props) {
  const W = p.width ?? 640;
  const H = p.height;
  const padL = p.compact ? 34 : 46;
  const padR = 14;
  const padT = 12;
  const padB = p.compact ? 30 : 34;
  const iw = W - padL - padR;
  const ih = H - padT - padB;

  const sx = (x: number) => {
    if (p.logX) {
      const lx = Math.log10(Math.max(1e-6, x));
      const l0 = Math.log10(p.xDomain[0]);
      const l1 = Math.log10(p.xDomain[1]);
      return padL + ((lx - l0) / (l1 - l0)) * iw;
    }
    return padL + ((x - p.xDomain[0]) / (p.xDomain[1] - p.xDomain[0])) * iw;
  };
  const sy = (y: number) => padT + ih - ((y - p.yDomain[0]) / (p.yDomain[1] - p.yDomain[0])) * ih;

  const path = (pts: Array<[number, number]>) =>
    pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${sx(pt[0]).toFixed(2)},${sy(pt[1]).toFixed(2)}`).join(' ');

  const areaPath = (pts: Array<[number, number]>) => {
    if (!pts.length) return '';
    const base = sy(Math.max(p.yDomain[0], 0));
    return `${path(pts)} L${sx(pts[pts.length - 1][0]).toFixed(2)},${base.toFixed(2)} L${sx(pts[0][0]).toFixed(2)},${base.toFixed(2)} Z`;
  };

  const xTicks = p.logX ? logTicks(p.xDomain[0], p.xDomain[1]) : niceTicks(p.xDomain[0], p.xDomain[1], p.xTicks ?? 6);
  const yTicks = niceTicks(p.yDomain[0], p.yDomain[1], p.yTicks ?? 4);

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img">
      {p.bands?.map((b, i) => (
        <rect key={i} x={sx(b.x0)} y={padT} width={Math.max(0, sx(b.x1) - sx(b.x0))} height={ih} fill={b.color} />
      ))}
      {yTicks.map((t) => (
        <line key={`gy${t}`} x1={padL} x2={W - padR} y1={sy(t)} y2={sy(t)} stroke="rgba(232,230,225,0.055)" />
      ))}
      {xTicks.map((t) => (
        <line key={`gx${t}`} x1={sx(t)} x2={sx(t)} y1={padT} y2={padT + ih} stroke="rgba(232,230,225,0.035)" />
      ))}
      {p.series.map((s, i) =>
        s.fill ? <path key={`a${i}`} d={areaPath(s.points)} fill={s.fill} stroke="none" /> : null,
      )}
      {p.series.map((s, i) => (
        <path
          key={`s${i}`}
          d={path(s.points)}
          fill="none"
          stroke={s.color}
          strokeWidth={s.width ?? 1.4}
          strokeDasharray={s.dash}
          strokeLinejoin="round"
          strokeLinecap="round"
          opacity={s.opacity ?? 1}
        />
      ))}
      {p.hLines?.map((l, i) => (
        <g key={`h${i}`}>
          <line x1={padL} x2={W - padR} y1={sy(l.y)} y2={sy(l.y)} stroke={l.color} strokeWidth={1} strokeDasharray={l.dash ?? '4 4'} opacity={0.8} />
          {l.label && (
            <text x={W - padR - 2} y={sy(l.y) - 4} textAnchor="end" fill={l.color} fontSize={9} fontFamily="JetBrains Mono, monospace">
              {l.label}
            </text>
          )}
        </g>
      ))}
      {p.vLines?.map((l, i) => (
        <g key={`v${i}`}>
          <line x1={sx(l.x)} x2={sx(l.x)} y1={padT} y2={padT + ih} stroke={l.color} strokeWidth={1} strokeDasharray={l.dash ?? '3 4'} opacity={0.75} />
          {l.label && (
            <text x={sx(l.x) + 4} y={padT + 10} fill={l.color} fontSize={9} fontFamily="JetBrains Mono, monospace">
              {l.label}
            </text>
          )}
        </g>
      ))}
      <g className="axis">
        {yTicks.map((t) => (
          <text key={`ty${t}`} x={padL - 7} y={sy(t) + 3} textAnchor="end">
            {Math.abs(t) >= 1000 ? t.toExponential(0) : t % 1 === 0 ? String(t) : Math.abs(t) < 0.1 ? t.toFixed(2) : Math.abs(t) < 1 ? t.toFixed(1) : t.toFixed(1)}
          </text>
        ))}
        {xTicks.map((t) => (
          <text key={`tx${t}`} x={sx(t)} y={H - padB + 12} textAnchor="middle">
            {t >= 1000 ? `${t / 1000}k` : t % 1 === 0 ? t : t.toFixed(1)}
          </text>
        ))}
      </g>
      <line x1={padL} x2={W - padR} y1={padT + ih} y2={padT + ih} stroke="rgba(232,230,225,0.16)" />
      {p.xLabel && (
        <text x={padL + iw / 2} y={H - 2} textAnchor="middle" fontSize={9.5} fontFamily="JetBrains Mono, monospace" fill="#646b75">
          {p.xLabel}
        </text>
      )}
      {p.yLabel && (
        <text x={11} y={padT + ih / 2} textAnchor="middle" transform={`rotate(-90 11 ${padT + ih / 2})`} fontSize={9.5} fontFamily="JetBrains Mono, monospace" fill="#646b75">
          {p.yLabel}
        </text>
      )}
      {p.children}
    </svg>
  );
}
