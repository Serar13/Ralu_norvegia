import { useState } from 'react';

const PALETTE = [
  '#23767b',
  '#72c0b3',
  '#6B8F71',
  '#9ecfb1',
  '#e0a458',
  '#e18178',
  '#a8d5ba',
];

/**
 * Interactive SVG Donut chart for Category sales breakdown.
 */
export default function DonutChart({
  items = [],
  totalLabel = 'Totalt',
  formatValue = (v) => String(v),
  emptyText = 'Ingen data',
}) {
  const [hovered, setHovered] = useState(null);

  const total = items.reduce((sum, item) => sum + Number(item.value ?? 0), 0);
  if (!items.length || total <= 0) {
    return <div className="an-chart-empty">{emptyText}</div>;
  }

  const size = 188;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 68;
  const strokeWidth = 24;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;
  const slices = items.map((item, idx) => {
    const pct = item.value / total;
    const dash = pct * circumference;
    const slice = {
      ...item,
      pct: Math.round(pct * 1000) / 10,
      color: PALETTE[idx % PALETTE.length],
      dash,
      offset,
    };
    offset += dash;
    return slice;
  });

  const active = hovered != null ? slices[hovered] : null;

  return (
    <div className="an-donut-wrap">
      <div className="an-donut-svg-box">
        <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={totalLabel}>
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="#F2FAF5"
            strokeWidth={strokeWidth}
          />
          {slices.map((slice, idx) => (
            <circle
              key={slice.label}
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke={slice.color}
              strokeWidth={hovered === idx ? strokeWidth + 4 : strokeWidth}
              strokeDasharray={`${Math.max(0, slice.dash - 2)} ${circumference}`}
              strokeDashoffset={-slice.offset}
              transform={`rotate(-90 ${cx} ${cy})`}
              style={{ cursor: 'pointer', transition: 'stroke-width 0.16s ease, opacity 0.16s ease' }}
              opacity={hovered == null || hovered === idx ? 1 : 0.45}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
            />
          ))}
        </svg>
        <div className="an-donut-center">
          <span>{active ? active.label : totalLabel}</span>
          <strong>{formatValue(active ? active.value : total)}</strong>
          {active && <small>{active.pct}%</small>}
        </div>
      </div>

      <ul className="an-donut-legend">
        {slices.map((slice, idx) => (
          <li
            key={slice.label}
            className={hovered === idx ? 'active' : ''}
            onMouseEnter={() => setHovered(idx)}
            onMouseLeave={() => setHovered(null)}
          >
            <span className="an-dot" style={{ background: slice.color }} />
            <span className="an-legend-name">{slice.label}</span>
            <span className="an-legend-pct">{slice.pct}%</span>
            <strong>{formatValue(slice.value)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
