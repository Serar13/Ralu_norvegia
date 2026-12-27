import { useState } from 'react';
import { Link } from 'react-router-dom';

const HOURS = Array.from({ length: 24 }, (_, i) => i);

/**
 * 7 × 24 Weekday × Hour order heatmap (Europe/Oslo) with smart peak & Happy Hour suggestion.
 */
export default function OrderHeatmap({ heatmap, at, formatCurrency }) {
  const [hovered, setHovered] = useState(null);
  const weekdaysShort = at('weekdaysShort');
  const weekdaysFull = at('weekdaysFull');
  const { grid, maxOrders, totalOrders, peak, quiet } = heatmap;

  const cellColor = (orders) => {
    if (!orders || !maxOrders) return '#F2FAF5';
    const ratio = orders / maxOrders;
    if (ratio <= 0.25) return '#cbe9dd';
    if (ratio <= 0.5) return '#9ecfb1';
    if (ratio <= 0.75) return '#72c0b3';
    return '#23767b';
  };

  return (
    <div className="an-heatmap-wrap">
      {totalOrders > 0 && (peak || quiet) && (
        <div className="an-heatmap-callouts">
          {peak && (
            <div className="an-hm-pill peak">
              <span className="an-hm-pill-label">{at('dash.heatmap.peakLabel')}</span>
              <strong>
                {weekdaysFull[peak.weekday]} {String(peak.hour).padStart(2, '0')}:00–{String(peak.hour + 2).padStart(2, '0')}:00
              </strong>
            </div>
          )}
          {quiet && (
            <div className="an-hm-pill happy">
              <div>
                <span className="an-hm-pill-label">{at('dash.heatmap.happyHourLabel')}</span>
                <strong>
                  {weekdaysFull[quiet.weekday]} {String(quiet.hour).padStart(2, '0')}:00–{String(quiet.hour + 2).padStart(2, '0')}:00
                </strong>
              </div>
              <Link to="/discounts" className="btn btn-sm btn-ghost">
                {at('dash.heatmap.createDiscount')} →
              </Link>
            </div>
          )}
        </div>
      )}

      <div className="an-hm-scroll">
        <div className="an-hm-grid">
          <div className="an-hm-corner" />
          {HOURS.map((h) => (
            <div className="an-hm-hour" key={h}>
              {h % 3 === 0 ? `${String(h).padStart(2, '0')}` : ''}
            </div>
          ))}

          {grid.map((row, dayIdx) => (
            <div className="an-hm-row-frag" key={dayIdx}>
              <div className="an-hm-day">{weekdaysShort[dayIdx]}</div>
              {row.map((cell, hourIdx) => (
                <button
                  type="button"
                  key={`${dayIdx}-${hourIdx}`}
                  className={`an-hm-cell ${hovered?.day === dayIdx && hovered?.hour === hourIdx ? 'active' : ''}`}
                  style={{ background: cellColor(cell.orders) }}
                  aria-label={`${weekdaysFull[dayIdx]} ${hourIdx}:00: ${cell.orders}`}
                  onMouseEnter={() => setHovered({ day: dayIdx, hour: hourIdx, ...cell })}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered({ day: dayIdx, hour: hourIdx, ...cell })}
                />
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="an-hm-footer">
        <div className="an-hm-readout">
          {hovered ? (
            <>
              <strong>
                {at('dash.heatmap.ordersAt', {
                  day: weekdaysFull[hovered.day],
                  hour: String(hovered.hour).padStart(2, '0'),
                  next: String((hovered.hour + 1) % 24).padStart(2, '0'),
                })}
              </strong>
              <span>
                {at('dash.heatmap.tooltipVal', {
                  orders: hovered.orders,
                  revenue: formatCurrency(hovered.revenue),
                })}
              </span>
            </>
          ) : totalOrders === 0 ? (
            <span className="muted">{at('dash.heatmap.noOrders')}</span>
          ) : (
            <span className="muted">{at('dash.heatmap.subtitle')}</span>
          )}
        </div>
        <div className="an-hm-legend">
          <span>{at('dash.heatmap.less')}</span>
          <i style={{ background: '#F2FAF5' }} />
          <i style={{ background: '#cbe9dd' }} />
          <i style={{ background: '#9ecfb1' }} />
          <i style={{ background: '#72c0b3' }} />
          <i style={{ background: '#23767b' }} />
          <span>{at('dash.heatmap.more')}</span>
        </div>
      </div>
    </div>
  );
}
