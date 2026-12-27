/**
 * Conversion funnel visualization with step-to-step % and biggest drop-off badge.
 */
export default function FunnelChart({ steps = [], labels = {}, at }) {
  const maxCount = Math.max(...steps.map((s) => s.count), 0);
  const firstCount = steps[0]?.count ?? 0;
  const lastCount = steps[steps.length - 1]?.count ?? 0;
  const overallPct = firstCount > 0 ? Math.round((lastCount / firstCount) * 1000) / 10 : 0;

  // Find biggest relative drop-off between consecutive steps where prev > 0
  let biggestDropIdx = -1;
  let biggestDropRate = 0;
  for (let i = 1; i < steps.length; i += 1) {
    const prev = steps[i - 1].count;
    const cur = steps[i].count;
    if (prev > 0) {
      const drop = Math.max(0, (prev - cur) / prev);
      if (drop > biggestDropRate) {
        biggestDropRate = drop;
        biggestDropIdx = i;
      }
    }
  }

  return (
    <div className="an-funnel">
      <div className="an-funnel-summary">
        <span>{at('dash.funnel.overallRate')}</span>
        <strong>{overallPct.toLocaleString('nb-NO', { maximumFractionDigits: 1 })}%</strong>
      </div>

      <div className="an-funnel-steps">
        {steps.map((step, idx) => {
          const widthPct = maxCount > 0 ? Math.max(6, Math.round((step.count / maxCount) * 100)) : 0;
          const prevCount = idx > 0 ? steps[idx - 1].count : null;
          const stepRate =
            prevCount != null && prevCount > 0
              ? Math.min(100, Math.round((step.count / prevCount) * 1000) / 10)
              : null;
          const isBiggestDrop = idx === biggestDropIdx && biggestDropRate >= 0.25;

          return (
            <div className="an-funnel-row" key={step.key}>
              <div className="an-funnel-meta">
                <div className="an-funnel-name">
                  <span className="an-funnel-idx">{idx + 1}</span>
                  <span>{labels[step.key] ?? step.key}</span>
                  {isBiggestDrop && (
                    <span className="an-dropoff-pill">{at('dash.funnel.dropoff')}</span>
                  )}
                </div>
                <div className="an-funnel-nums">
                  <strong>{step.count.toLocaleString('nb-NO')}</strong>
                  {stepRate != null && (
                    <span className={isBiggestDrop ? 'neg' : ''}>
                      {at('dash.funnel.stepRate', { pct: stepRate })}
                    </span>
                  )}
                </div>
              </div>
              <div className="an-funnel-track">
                <div
                  className={`an-funnel-bar ${isBiggestDrop ? 'warn' : ''}`}
                  style={{ width: `${widthPct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {maxCount === 0 && (
        <p className="an-funnel-hint">{at('dash.funnel.noEventsHint')}</p>
      )}
    </div>
  );
}
