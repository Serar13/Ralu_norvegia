import { useId, useState } from 'react';

/**
 * Interactive SVG Area/Line chart with dashed previous-period overlay
 * and hover crosshair + floating tooltip.
 */
export default function TimeSeriesChart({
  series = [],
  prevSeries = [],
  metric = 'revenue',
  compare = false,
  formatValue = (v) => String(v),
  formatCompact = (v) => String(v),
  currentLabel = 'Valgt periode',
  previousLabel = 'Forrige periode',
  ordersFormatter = (n) => `${n}`,
  emptyText = 'Ingen data',
}) {
  const gradId = useId();
  const [hoverIdx, setHoverIdx] = useState(null);

  if (!series.length) {
    return <div className="an-chart-empty">{emptyText}</div>;
  }

  const width = 820;
  const height = 270;
  const pad = { top: 18, right: 20, bottom: 34, left: 62 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const curVals = series.map((d) => Number(d[metric] ?? 0));
  const prevVals = compare
    ? series.map((_, i) => Number(prevSeries[i]?.[metric] ?? 0))
    : [];

  const rawMax = Math.max(...curVals, ...(compare ? prevVals : [0]), 1);
  const niceMax = computeNiceMax(rawMax);

  const count = series.length;
  const xFor = (i) => (count === 1 ? pad.left + plotW / 2 : pad.left + (i / (count - 1)) * plotW);
  const yFor = (v) => pad.top + plotH - (Math.max(0, v) / niceMax) * plotH;

  const curPts = curVals.map((v, i) => ({ x: xFor(i), y: yFor(v) }));
  const prevPts = compare ? prevVals.map((v, i) => ({ x: xFor(i), y: yFor(v) })) : [];

  const curLine = buildSmoothPath(curPts);
  const curArea =
    curPts.length > 1
      ? `${curLine} L ${curPts[curPts.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${curPts[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`
      : '';
  const prevLine = compare && prevPts.length > 1 ? buildSmoothPath(prevPts) : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
    val: niceMax * t,
    y: pad.top + plotH - t * plotH,
  }));

  const maxXTicks = 7;
  const step = Math.max(1, Math.ceil(count / maxXTicks));
  const xTickIndices = [];
  for (let i = 0; i < count; i += step) xTickIndices.push(i);
  if (xTickIndices[xTickIndices.length - 1] !== count - 1) {
    xTickIndices.push(count - 1);
  }

  const active = hoverIdx != null ? series[hoverIdx] : null;
  const activePrev = hoverIdx != null && compare ? prevSeries[hoverIdx] : null;
  const activeX = hoverIdx != null ? xFor(hoverIdx) : 0;
  const activeY = hoverIdx != null ? yFor(curVals[hoverIdx]) : 0;
  const tooltipLeftPct = hoverIdx != null ? (activeX / width) * 100 : 0;

  return (
    <div className="an-ts-wrap" onMouseLeave={() => setHoverIdx(null)}>
      <svg
        className="an-ts-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={currentLabel}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#72c0b3" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#72c0b3" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines + Y labels */}
        {yTicks.map((tick, idx) => (
          <g key={idx}>
            <line
              x1={pad.left}
              y1={tick.y}
              x2={width - pad.right}
              y2={tick.y}
              stroke="#E2DDD5"
              strokeDasharray={idx === 0 ? undefined : '3 4'}
              strokeWidth="1"
            />
            <text
              x={pad.left - 10}
              y={tick.y + 4}
              textAnchor="end"
              fontSize="11"
              fill="#7A8E7F"
            >
              {formatCompact(tick.val)}
            </text>
          </g>
        ))}

        {/* X axis ticks */}
        {xTickIndices.map((idx) => (
          <text
            key={idx}
            x={xFor(idx)}
            y={height - 10}
            textAnchor={idx === 0 ? 'start' : idx === count - 1 ? 'end' : 'middle'}
            fontSize="11"
            fill="#7A8E7F"
          >
            {series[idx].shortLabel}
          </text>
        ))}

        {/* Previous period dashed line */}
        {compare && prevLine && (
          <path
            d={prevLine}
            fill="none"
            stroke="#9ecfb1"
            strokeWidth="2"
            strokeDasharray="6 5"
            strokeLinecap="round"
          />
        )}

        {/* Current period area + line */}
        {curArea && <path d={curArea} fill={`url(#${gradId})`} />}
        {curLine && (
          <path
            d={curLine}
            fill="none"
            stroke="#23767b"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Single point fallback */}
        {curPts.length === 1 && (
          <circle cx={curPts[0].x} cy={curPts[0].y} r="5" fill="#23767b" />
        )}

        {/* Active hover crosshair & markers */}
        {hoverIdx != null && (
          <g>
            <line
              x1={activeX}
              y1={pad.top}
              x2={activeX}
              y2={pad.top + plotH}
              stroke="#72c0b3"
              strokeWidth="1.4"
              strokeDasharray="3 3"
            />
            {compare && prevPts[hoverIdx] && (
              <circle
                cx={prevPts[hoverIdx].x}
                cy={prevPts[hoverIdx].y}
                r="4"
                fill="#fff"
                stroke="#6B8F71"
                strokeWidth="2"
              />
            )}
            <circle
              cx={activeX}
              cy={activeY}
              r="5.5"
              fill="#23767b"
              stroke="#fff"
              strokeWidth="2.5"
            />
          </g>
        )}

        {/* Invisible hit targets per bucket */}
        {series.map((_, idx) => {
          const sliceW = count === 1 ? plotW : plotW / count;
          const hitX = count === 1 ? pad.left : xFor(idx) - sliceW / 2;
          return (
            <rect
              key={idx}
              x={Math.max(pad.left, hitX)}
              y={pad.top}
              width={sliceW}
              height={plotH}
              fill="transparent"
              style={{ cursor: 'crosshair' }}
              onMouseEnter={() => setHoverIdx(idx)}
              onFocus={() => setHoverIdx(idx)}
            />
          );
        })}
      </svg>

      {active && (
        <div
          className={`an-ts-tooltip ${tooltipLeftPct > 68 ? 'flip-left' : ''}`}
          style={{ left: `${Math.min(Math.max(tooltipLeftPct, 8), 92)}%` }}
        >
          <div className="an-ts-tip-date">{active.label}</div>
          <div className="an-ts-tip-row">
            <span className="an-dot" style={{ background: '#23767b' }} />
            <span>{currentLabel}</span>
            <strong>{formatValue(active[metric])}</strong>
          </div>
          {metric !== 'orders' && (
            <div className="an-ts-tip-sub">{ordersFormatter(active.orders)}</div>
          )}
          {compare && activePrev && (
            <div className="an-ts-tip-row prev">
              <span className="an-dot dashed" />
              <span>{previousLabel}</span>
              <strong>{formatValue(activePrev[metric])}</strong>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function computeNiceMax(val) {
  if (val <= 0) return 10;
  const pow = 10 ** Math.floor(Math.log10(val));
  const norm = val / pow;
  if (norm <= 1.2) return 1.2 * pow;
  if (norm <= 2) return 2 * pow;
  if (norm <= 5) return 5 * pow;
  return 10 * pow;
}

function buildSmoothPath(pts) {
  if (!pts.length) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX.toFixed(1)} ${p0.y.toFixed(1)}, ${midX.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}
