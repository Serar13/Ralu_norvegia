const BAR_COLORS = ['#23767b', '#72c0b3', '#6B8F71', '#9ecfb1', '#e0a458'];

/**
 * Clean horizontal progress-bar breakdown for Payment Methods, Traffic Sources, Devices.
 */
export default function HorizontalBars({ items = [], emptyText = 'Ingen data', subFormatter }) {
  const total = items.reduce((s, i) => s + Number(i.value ?? 0), 0);

  if (!items.length || total <= 0) {
    return <div className="an-chart-empty">{emptyText}</div>;
  }

  return (
    <div className="an-hbars">
      {items.map((item, idx) => {
        const pct = Math.round((item.value / total) * 1000) / 10;
        const color = item.color || BAR_COLORS[idx % BAR_COLORS.length];
        return (
          <div className="an-hbar-row" key={item.key || item.label}>
            <div className="an-hbar-top">
              <span className="an-hbar-label">{item.label}</span>
              <span className="an-hbar-meta">
                <strong>{pct}%</strong>
                <span>{subFormatter ? subFormatter(item) : item.value.toLocaleString('nb-NO')}</span>
              </span>
            </div>
            <div className="an-hbar-track">
              <div className="an-hbar-fill" style={{ width: `${Math.max(3, pct)}%`, background: color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
