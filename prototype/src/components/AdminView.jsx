import React, { useState } from 'react';
import {
  BarChart3,
  Tag,
  ShoppingBag,
  Users,
  Zap,
  Truck,
  Check,
  Sparkles,
  Printer,
  X,
  TrendingUp,
  Award,
  Package,
  Newspaper,
  Send,
  CalendarCheck,
  SlidersHorizontal,
  Plus,
  Edit3,
} from 'lucide-react';
import {
  ANALYTICS_PERIODS,
  PAYMENT_BREAKDOWN,
  TRAFFIC_BREAKDOWN,
  HEATMAP_DAYS,
  HEATMAP_HOURS,
  HEATMAP_VALUES,
  INITIAL_BLOG_POSTS,
  INITIAL_NEWSLETTER,
  INITIAL_WEEK_TEMPLATES,
} from '../data.js';

function MiniSpark({ values }) {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values
    .map((v, i) => `${(i / (values.length - 1)) * 64},${22 - ((v - min) / span) * 18}`)
    .join(' ');
  return (
    <svg width="68" height="24" viewBox="0 0 68 24">
      <polyline fill="none" stroke="#23767b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" points={pts} />
    </svg>
  );
}

function RevenueChart({ series }) {
  const maxVal = Math.max(...series.map((d) => Math.max(d.current, d.prev))) * 1.12;
  const w = 520;
  const h = 180;
  const padX = 28;
  const padY = 18;
  const xFor = (i) => padX + (i / Math.max(1, series.length - 1)) * (w - padX * 2);
  const yFor = (v) => h - padY - (v / maxVal) * (h - padY * 2);

  const curPts = series.map((d, i) => `${xFor(i)},${yFor(d.current)}`).join(' ');
  const prevPts = series.map((d, i) => `${xFor(i)},${yFor(d.prev)}`).join(' ');
  const areaPts = `${xFor(0)},${h - padY} ${curPts} ${xFor(series.length - 1)},${h - padY}`;

  return (
    <svg viewBox={`0 0 ${w} ${h + 24}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      <defs>
        <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#72c0b3" stopOpacity="0.38" />
          <stop offset="100%" stopColor="#72c0b3" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <line key={f} x1={padX} x2={w - padX} y1={yFor(maxVal * f)} y2={yFor(maxVal * f)} stroke="#e6efea" strokeDasharray="3 3" />
      ))}
      <polygon points={areaPts} fill="url(#revGrad)" />
      <polyline fill="none" stroke="#9ab5a8" strokeWidth="2" strokeDasharray="5 4" points={prevPts} />
      <polyline fill="none" stroke="#23767b" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={curPts} />
      {series.map((d, i) => (
        <g key={d.label}>
          <circle cx={xFor(i)} cy={yFor(d.current)} r="4.5" fill="#fff" stroke="#23767b" strokeWidth="2.5" />
          <text x={xFor(i)} y={h + 10} textAnchor="middle" fontSize="11" fill="#6c8075" fontWeight="600">
            {d.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

export default function AdminView({
  subPage,
  setSubPage,
  period,
  setPeriod,
  products,
  onRestockProduct,
  discounts,
  onToggleDiscount,
  onAddPresetDiscount,
  freeShippingThreshold,
  setFreeShippingThreshold,
  orders,
  selectedOrderId,
  setSelectedOrderId,
  onShipOrder,
  customers,
  selectedCustomerId,
  setSelectedCustomerId,
  loyaltyConfig,
  setLoyaltyConfig,
  streakTiers,
  onUpdateTier,
  onSendTestNewsletter,
}) {
  const [trackingDraft, setTrackingDraft] = useState('704381920555');
  const [printPreview, setPrintPreview] = useState(false);
  const [editingTierId, setEditingTierId] = useState(null);
  const [tierBonusDraft, setTierBonusDraft] = useState(500);
  const [selectedTemplateId, setSelectedTemplateId] = useState('w1');

  const periodData = ANALYTICS_PERIODS[period] || ANALYTICS_PERIODS['30d'];
  const selectedOrder = orders.find((o) => o.id === selectedOrderId) || null;
  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId) || null;
  const lowStockCount = products.filter((p) => p.inventory <= 5).length;

  // Dynamic Margin Simulator calculation
  const baseCost = 2.6;
  const multCost = loyaltyConfig.appSubscriberMultiplier ? 0.8 : 0;
  const stackCost = loyaltyConfig.stackWithPromotions ? 1.7 : 0;
  const capAdj = (loyaltyConfig.maxDiscountPctOfCart - 15) * 0.08;
  const minAdj = (599 - loyaltyConfig.minOrderForRedeem) * 0.002;
  const estimatedCostPct = Math.max(1.2, +(baseCost + multCost + stackCost + capAdj + minAdj).toFixed(1));
  const healthyMargin = estimatedCostPct <= 4.5;

  const topMembers = [...customers]
    .filter((c) => c.appUser)
    .sort((a, b) => (b.points || 0) - (a.points || 0));

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--muted)', padding: '6px 12px' }}>
          Nettbutikk
        </div>
        <button
          className={`admin-nav-btn ${subPage === 'overview' ? 'active' : ''}`}
          data-tour="admin-nav-overview"
          onClick={() => setSubPage('overview')}
        >
          <BarChart3 size={17} /> Oversikt
        </button>
        <button
          className={`admin-nav-btn ${subPage === 'loyalty' ? 'active' : ''}`}
          data-tour="admin-nav-loyalty"
          onClick={() => setSubPage('loyalty')}
        >
          <Award size={17} /> Loialitet & Poeng
          <span className="admin-nav-badge" style={{ background: '#b8860b' }}>Ny</span>
        </button>
        <button
          className={`admin-nav-btn ${subPage === 'discounts' ? 'active' : ''}`}
          data-tour="admin-nav-discounts"
          onClick={() => setSubPage('discounts')}
        >
          <Tag size={17} /> Rabatter & Happy Hour
        </button>
        <button
          className={`admin-nav-btn ${subPage === 'products' ? 'active' : ''}`}
          data-tour="admin-nav-products"
          onClick={() => setSubPage('products')}
        >
          <Package size={17} /> Produkter
          {lowStockCount > 0 && (
            <span className="admin-nav-badge" style={{ background: 'var(--coral)' }}>{lowStockCount}</span>
          )}
        </button>
        <button
          className={`admin-nav-btn ${subPage === 'orders' ? 'active' : ''}`}
          data-tour="admin-nav-orders"
          onClick={() => setSubPage('orders')}
        >
          <ShoppingBag size={17} /> Bestillinger
          <span className="admin-nav-badge">{orders.filter((o) => o.status === 'processing').length}</span>
        </button>
        <button
          className={`admin-nav-btn ${subPage === 'customers' ? 'active' : ''}`}
          data-tour="admin-nav-customers"
          onClick={() => setSubPage('customers')}
        >
          <Users size={17} /> Kunder
        </button>

        <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--muted)', padding: '12px 12px 6px' }}>
          Innhold & App
        </div>
        <button
          className={`admin-nav-btn ${subPage === 'marketing' ? 'active' : ''}`}
          data-tour="admin-nav-marketing"
          onClick={() => setSubPage('marketing')}
        >
          <Newspaper size={17} /> Blogg & Nyhetsbrev
        </button>
        <button
          className={`admin-nav-btn ${subPage === 'templates' ? 'active' : ''}`}
          data-tour="admin-nav-templates"
          onClick={() => setSubPage('templates')}
        >
          <CalendarCheck size={17} /> App Ukesmaler
        </button>
      </aside>

      <div>
        {subPage === 'overview' && (
          <>
            <div className="card-title-row">
              <div>
                <h2 style={{ fontSize: '1.25rem' }}>Butikk-statistikk (Shopify+)</h2>
                <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                  Sammenlignet med forrige periode • Automatisk oppdatering
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="live-pill">
                  <span className="pulse-dot" /> Live nå: 14 besøkende
                </span>
                {(['7d', '30d', '90d']).map((p) => (
                  <button
                    key={p}
                    data-tour={`period-${p}`}
                    className={`pill-btn ${period === p ? 'primary' : ''}`}
                    onClick={() => setPeriod(p)}
                  >
                    {ANALYTICS_PERIODS[p].label.no}
                  </button>
                ))}
              </div>
            </div>

            <div className="kpi-grid">
              {[
                { label: 'Omsetning', ...periodData.kpis.revenue },
                { label: 'Bestillinger', ...periodData.kpis.orders },
                { label: 'Snittordre (AOV)', ...periodData.kpis.aov },
                { label: 'Konverteringsrate', ...periodData.kpis.conversion },
                { label: 'Tilbakevendende', ...periodData.kpis.returning },
                { label: 'Lojalitetskostnad', ...periodData.kpis.loyaltyRedeem },
                { label: 'Snitt LTV', ...periodData.kpis.ltv },
                { label: 'App-kjøpere', ...periodData.kpis.appBuyers },
              ].map((k) => (
                <div className="kpi-card" key={k.label}>
                  <div className="kpi-label">{k.label}</div>
                  <div className="kpi-value">{k.value}</div>
                  <div className="kpi-foot">
                    <span className="delta-up">▲ {k.delta}</span>
                    <MiniSpark values={k.spark} />
                  </div>
                </div>
              ))}
            </div>

            <div className="dash-two-col">
              <div className="card">
                <div className="card-title-row">
                  <h3>Omsetning over tid</h3>
                  <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                    ━━ Denne perioden &nbsp; ┅┅ Forrige periode
                  </span>
                </div>
                <RevenueChart series={periodData.series} />
              </div>

              <div className="card">
                <div className="card-title-row">
                  <h3>Konverteringstrakt (Funnel)</h3>
                  <TrendingUp size={16} color="var(--teal)" />
                </div>
                {periodData.funnel.map((s) => (
                  <div className="funnel-step" key={s.label}>
                    <div className="funnel-meta">
                      <span>{s.label}</span>
                      <span>
                        {s.count.toLocaleString('nb-NO')} ({s.pct}%)
                      </span>
                    </div>
                    <div className="funnel-bar-bg">
                      <div className="funnel-bar-fill" style={{ width: `${Math.max(6, s.pct)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="dash-three-col">
              <div className="card" data-tour="heatmap-card">
                <div className="card-title-row">
                  <h3>Ordrekart (Oslo-tid)</h3>
                  <span className="seg-tag">⚡ Tips: Tir 20–22</span>
                </div>
                <div className="heatmap-grid">
                  <div />
                  {HEATMAP_HOURS.map((h) => (
                    <div key={h} style={{ textAlign: 'center', color: 'var(--muted)', fontWeight: 600 }}>
                      {h}
                    </div>
                  ))}
                  {HEATMAP_DAYS.map((day, dIdx) => (
                    <React.Fragment key={day}>
                      <div style={{ fontWeight: 600, color: 'var(--ink-soft)' }}>{day}</div>
                      {HEATMAP_VALUES[dIdx].map((val, hIdx) => {
                        const alpha = 0.1 + (val / 10) * 0.85;
                        return (
                          <div
                            key={`${day}-${hIdx}`}
                            className="heatmap-cell"
                            style={{
                              background: `rgba(35, 118, 123, ${alpha.toFixed(2)})`,
                              color: val >= 6 ? '#fff' : '#1d3326',
                            }}
                          >
                            {val}
                          </div>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>
              </div>

              <div className="card" data-tour="insights-card">
                <div className="card-title-row">
                  <h3>Betaling & Trafikk</h3>
                </div>
                {PAYMENT_BREAKDOWN.map((p) => (
                  <div className="funnel-step" key={p.label}>
                    <div className="funnel-meta">
                      <span>{p.label}</span>
                      <span>{p.pct}%</span>
                    </div>
                    <div className="funnel-bar-bg">
                      <div className="funnel-bar-fill" style={{ width: `${p.pct}%`, background: p.color }} />
                    </div>
                  </div>
                ))}
                <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--line)', fontSize: '0.78rem', color: 'var(--muted)' }}>
                  Topp trafikkilde: <strong style={{ color: 'var(--ink)' }}>{TRAFFIC_BREAKDOWN[0].label} ({TRAFFIC_BREAKDOWN[0].pct}%)</strong>
                </div>
              </div>

              <div className="card">
                <div className="card-title-row">
                  <h3>Automatisk innsikt</h3>
                  <Sparkles size={16} color="var(--teal)" />
                </div>
                <div className="insight-list">
                  <div className="insight-item">
                    Omsetningen er opp <strong>{periodData.kpis.revenue.delta}</strong> vs. forrige periode.
                  </div>
                  <div className="insight-item">
                    <strong>Startsett Rask Rutine</strong> & <strong>Universalstein</strong> står for 52% av salget.
                  </div>
                  <div className="insight-item">
                    <strong>Beste Happy Hour-tid:</strong> Tirsdag kl. 20–22 (lavest trafikk — stort vekstpotensial).
                  </div>
                  <div className="insight-item" style={{ borderLeftColor: 'var(--coral)' }}>
                    <strong>Lavt lager:</strong> {lowStockCount} produkter har ≤ 5 på lager.
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {subPage === 'loyalty' && (
          <>
            <div className="card" style={{ marginBottom: 16 }}>
              <div className="card-title-row">
                <div>
                  <h2 style={{ fontSize: '1.2rem' }}>Loialitet & Poeng — Vaskmedmeg Club</h2>
                  <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                    Streak-nivåer fra mobilappen + full kontroll på rabatt-margin i nettbutikken
                  </span>
                </div>
                <span className="live-pill">
                  <Award size={14} /> 803 aktive medlemmer
                </span>
              </div>

              <div className="margin-sim-card">
                <div>
                  <div style={{ fontSize: '0.74rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--teal)', letterSpacing: '0.04em' }}>
                    Live Margin Simulator
                  </div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800, marginTop: 3 }}>
                    Estimert lojalitetskostnad: {String(estimatedCostPct).replace('.', ',')}% av omsetning
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--muted)', marginTop: 2 }}>
                    Beregnet ut fra snittordre 696 kr, innløsningsrate 42% og dine sikkerhetsgrenser under.
                  </div>
                </div>
                <span className={healthyMargin ? 'margin-badge-ok' : 'margin-badge-warn'}>
                  {healthyMargin ? '✅ Sunn margin' : '⚠️ Høy rabattbelastning'}
                </span>
              </div>

              <div className="loyalty-controls-grid">
                <div className="control-row">
                  <div>
                    <strong style={{ fontSize: '0.86rem', display: 'block' }}>Min. ordre for poengbruk</strong>
                    <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Beskytter margin på småordrer</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="number"
                      value={loyaltyConfig.minOrderForRedeem}
                      onChange={(e) => setLoyaltyConfig((c) => ({ ...c, minOrderForRedeem: Number(e.target.value) || 0 }))}
                      style={{ width: 76, padding: '6px 8px', borderRadius: 9, border: '1px solid var(--line)', fontWeight: 700 }}
                    />
                    <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>kr</span>
                  </div>
                </div>

                <div className="control-row">
                  <div>
                    <strong style={{ fontSize: '0.86rem', display: 'block' }}>Maks rabatt-tak av kurv</strong>
                    <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Hard grense per ordre (maxDiscountPctOfCart)</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="number"
                      value={loyaltyConfig.maxDiscountPctOfCart}
                      onChange={(e) => setLoyaltyConfig((c) => ({ ...c, maxDiscountPctOfCart: Number(e.target.value) || 5 }))}
                      style={{ width: 64, padding: '6px 8px', borderRadius: 9, border: '1px solid var(--line)', fontWeight: 700 }}
                    />
                    <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>%</span>
                  </div>
                </div>

                <div className="control-row">
                  <div>
                    <strong style={{ fontSize: '0.86rem', display: 'block' }}>Kombiner med kampanjer (stackWithPromotions)</strong>
                    <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>AV anbefales for å unngå dobbel rabatt</span>
                  </div>
                  <button
                    type="button"
                    data-tour="loyalty-stack-toggle"
                    className={`switch-btn ${loyaltyConfig.stackWithPromotions ? 'on' : ''}`}
                    onClick={() => setLoyaltyConfig((c) => ({ ...c, stackWithPromotions: !c.stackWithPromotions }))}
                  />
                </div>

                <div className="control-row">
                  <div>
                    <strong style={{ fontSize: '0.86rem', display: 'block' }}>2× poeng for app-abonnenter</strong>
                    <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Ekstra insentiv til å beholde app-abonnement</span>
                  </div>
                  <button
                    type="button"
                    data-tour="loyalty-2x-toggle"
                    className={`switch-btn ${loyaltyConfig.appSubscriberMultiplier ? 'on' : ''}`}
                    onClick={() => setLoyaltyConfig((c) => ({ ...c, appSubscriberMultiplier: !c.appSubscriberMultiplier }))}
                  />
                </div>
              </div>

              <div className="card-title-row" style={{ marginTop: 6 }}>
                <h3>Streak-nivåer (30 / 60 / 100 / 200 dager)</h3>
                <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>Klikk «Rediger» for å justere bonuspoeng live</span>
              </div>

              <div className="tier-grid">
                {streakTiers.map((t) => {
                  const isEditing = editingTierId === t.id;
                  return (
                    <div className={`tier-card ${isEditing ? 'editing' : ''}`} key={t.id}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '1.35rem' }}>{t.emoji}</span>
                        <span className="seg-tag">{t.days} dager</span>
                      </div>
                      <strong style={{ fontSize: '0.98rem', color: t.color }}>{t.name}</strong>
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--teal)' }}>
                        +{t.bonusPoints} bonuspoeng
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--muted)', flex: 1 }}>{t.perk}</div>

                      {isEditing ? (
                        <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <label style={{ fontSize: '0.72rem', fontWeight: 700 }}>Bonuspoeng ved {t.days}d:</label>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <input
                              type="number"
                              value={tierBonusDraft}
                              onChange={(e) => setTierBonusDraft(Number(e.target.value) || 0)}
                              style={{ width: '100%', padding: '5px 8px', borderRadius: 8, border: '1px solid var(--teal)', fontWeight: 700 }}
                            />
                            <button
                              type="button"
                              data-tour={`save-tier-${t.id}`}
                              className="btn btn-mint btn-sm"
                              onClick={() => {
                                onUpdateTier(t.id, tierBonusDraft);
                                setEditingTierId(null);
                              }}
                            >
                              Lagre
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
                          <span style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>{t.membersCount} medlemmer</span>
                          <button
                            type="button"
                            data-tour={`edit-tier-${t.id}`}
                            className="pill-btn"
                            style={{ padding: '4px 9px', fontSize: '0.73rem' }}
                            onClick={() => {
                              setEditingTierId(t.id);
                              setTierBonusDraft(t.bonusPoints + 100);
                            }}
                          >
                            <Edit3 size={12} /> Rediger
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="card" data-tour="loyalty-members-card">
              <div className="card-title-row">
                <h3>Topp app-medlemmer (Poeng & Streak)</h3>
                <span className="delta-up">Live synkronisert med mobilapp</span>
              </div>
              <table className="table">
                <thead>
                  <tr>
                    <th>Medlem</th>
                    <th>Nivå</th>
                    <th>Streak</th>
                    <th>Poengsaldo</th>
                    <th>Livstidsverdi (LTV)</th>
                  </tr>
                </thead>
                <tbody>
                  {topMembers.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <strong>{m.name}</strong>
                        <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{m.city} • {m.orders} ordrer</div>
                      </td>
                      <td><span className="seg-tag vip">{m.tier}</span></td>
                      <td><strong>🔥 {m.streak} dager</strong></td>
                      <td><strong style={{ color: 'var(--teal)' }}>{m.points.toLocaleString('nb-NO')} poeng</strong></td>
                      <td><strong>{m.totalSpent.toLocaleString('nb-NO')} kr</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {subPage === 'discounts' && (
          <div className="card">
            <div className="card-title-row">
              <div>
                <h2>Rabatter & Happy Hour</h2>
                <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                  Aktiver ferdige kampanjer med 1 klikk — alt oppdateres live i nettbutikken
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Truck size={15} color="var(--teal)" />
                <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>Fri frakt over:</span>
                <input
                  type="number"
                  value={freeShippingThreshold}
                  onChange={(e) => setFreeShippingThreshold(Number(e.target.value) || 0)}
                  style={{ width: 80, padding: '5px 8px', borderRadius: 8, border: '1px solid var(--line)', fontWeight: 700 }}
                />
                <span style={{ fontSize: '0.82rem' }}>kr</span>
              </div>
            </div>

            <div className="presets-row">
              <button
                className="pill-btn primary"
                data-tour="preset-weekend"
                onClick={() =>
                  onAddPresetDiscount({
                    id: 'helgetilbud',
                    title: 'Helgetilbud -15%',
                    kind: 'automatic',
                    code: '',
                    type: 'percent',
                    value: 15,
                    badge: '🧹 HELGETILBUD -15%',
                    scheduleLabel: 'Lør–Søn 00:00–23:59 (Oslo)',
                    usedCount: 0,
                    active: true,
                  })
                }
              >
                <Zap size={14} /> + Helgetilbud (-15%)
              </button>
              <button className="pill-btn" onClick={() => onToggleDiscount('happy-hour-fri')}>
                ⚡ Fredags Happy Hour (-20%)
              </button>
              <button className="pill-btn">🎉 Velkomstkode (VELKOMMEN10)</button>
            </div>

            <div className="discount-cards">
              {discounts.map((d) => (
                <div className={`discount-card ${d.active ? 'active' : ''}`} key={d.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="promo-tag">{d.badge}</span>
                    <button
                      type="button"
                      data-tour={`toggle-${d.id}`}
                      className={`switch-btn ${d.active ? 'on' : ''}`}
                      onClick={() => onToggleDiscount(d.id)}
                      aria-label={`Toggle ${d.title}`}
                    />
                  </div>
                  <div>
                    <strong style={{ fontSize: '0.98rem' }}>{d.title}</strong>
                    <div style={{ fontSize: '0.8rem', color: 'var(--muted)', marginTop: 2 }}>{d.scheduleLabel}</div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', marginTop: 'auto' }}>
                    <span className={d.active ? 'delta-up' : 'soft-tag'}>
                      {d.active ? '● Aktiv nå' : 'Pauset'}
                    </span>
                    <span style={{ color: 'var(--muted)' }}>Brukt {d.usedCount} ganger</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {subPage === 'products' && (
          <div className="card">
            <div className="card-title-row">
              <div>
                <h2>Produkter & Lager ({products.length})</h2>
                <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                  Sanntids lageroversikt med automatisk varsel ved ≤ 5 på lager
                </span>
              </div>
              <span className={lowStockCount > 0 ? 'low-stock-badge' : 'ok-stock-badge'}>
                {lowStockCount > 0 ? `⚠️ ${lowStockCount} produkter har lavt lager` : '✅ Alle produkter på lager'}
              </span>
            </div>

            <div className="admin-products-grid">
              {products.map((p) => {
                const isLow = p.inventory <= 5;
                return (
                  <div className={`admin-product-card ${isLow ? 'low-stock' : ''}`} key={p.id}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <img
                        src={p.image}
                        alt={p.title}
                        style={{ width: 64, height: 64, objectFit: 'contain', background: '#f4f8f6', borderRadius: 12, padding: 6 }}
                      />
                      <div style={{ flex: 1 }}>
                        <strong style={{ fontSize: '0.92rem', display: 'block' }}>{p.title}</strong>
                        <span style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>{p.sku} • {p.category}</span>
                        <div style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--teal)', marginTop: 2 }}>{p.price} kr</div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, borderTop: '1px solid var(--line)' }}>
                      <span className={isLow ? 'low-stock-badge' : 'ok-stock-badge'}>
                        {isLow ? `⚠️ ${p.inventory} på lager` : `✓ ${p.inventory} på lager`}
                      </span>
                      <button
                        type="button"
                        data-tour={`restock-${p.id}`}
                        className={`btn btn-sm ${isLow ? 'btn-mint' : 'btn-ghost'}`}
                        onClick={() => onRestockProduct(p.id, 25)}
                      >
                        <Plus size={13} /> Fyll på (+25)
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {subPage === 'orders' && (
          <div className="card">
            <div className="card-title-row">
              <h2>Bestillinger ({orders.length})</h2>
              <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Klikk på en ordre for sporing, notater og pakkseddel</span>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Ordre</th>
                  <th>Kunde</th>
                  <th>Betaling</th>
                  <th>Status</th>
                  <th>Totalt</th>
                  <th>Tidspunkt</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o, idx) => (
                  <tr
                    key={o.id}
                    className="clickable"
                    data-tour={idx === 0 ? 'first-order-row' : undefined}
                    onClick={() => {
                      setSelectedOrderId(o.id);
                      setTrackingDraft(o.trackingNumber || '704381920555');
                      setPrintPreview(false);
                    }}
                  >
                    <td><strong>#{o.id}</strong></td>
                    <td>
                      <strong>{o.customer.name}</strong>
                      <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>{o.customer.email}</div>
                    </td>
                    <td>{o.paymentMethod}</td>
                    <td>
                      <span className={`status-badge status-${o.status}`}>
                        {o.status === 'processing' ? 'Behandles' : o.status === 'packed' ? 'Pakket' : 'Sendt'}
                      </span>
                    </td>
                    <td><strong>{o.total} kr</strong></td>
                    <td style={{ color: 'var(--muted)' }}>{o.createdAt}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {selectedOrder && (
              <div className="drawer-backdrop" onClick={() => setSelectedOrderId(null)}>
                <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
                  <div className="drawer-head">
                    <h2>Ordre #{selectedOrder.id}</h2>
                    <button className="pill-btn" onClick={() => setSelectedOrderId(null)}>
                      <X size={15} />
                    </button>
                  </div>
                  <div className="drawer-body">
                    <div style={{ marginBottom: 14 }}>
                      <strong>{selectedOrder.customer.name}</strong>
                      <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
                        {selectedOrder.customer.address} • {selectedOrder.customer.phone}
                      </div>
                    </div>

                    {selectedOrder.items.map((it) => (
                      <div className="cart-row" key={it.productId}>
                        <img src={it.image} alt={it.title} />
                        <div style={{ flex: 1 }}>
                          <strong style={{ fontSize: '0.86rem' }}>{it.title}</strong>
                          <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>{it.qty} × {it.price} kr</div>
                        </div>
                        <strong>{it.qty * it.price} kr</strong>
                      </div>
                    ))}

                    <div className="totals-box">
                      <div className="totals-line"><span>Delsum</span><span>{selectedOrder.subtotal} kr</span></div>
                      {selectedOrder.discountTotal > 0 && (
                        <div className="totals-line discount">
                          <span>{selectedOrder.discountLabel || 'Rabatt'}</span>
                          <span>−{selectedOrder.discountTotal} kr</span>
                        </div>
                      )}
                      <div className="totals-line"><span>Frakt</span><span>{selectedOrder.shipping === 0 ? 'Gratis' : `${selectedOrder.shipping} kr`}</span></div>
                      <div className="totals-line grand"><span>Totalt betalt ({selectedOrder.paymentMethod})</span><span>{selectedOrder.total} kr</span></div>
                    </div>

                    <div style={{ marginBottom: 14 }}>
                      <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: 5 }}>
                        Posten / Bring sporingsnummer
                      </label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          value={trackingDraft}
                          onChange={(e) => setTrackingDraft(e.target.value)}
                          style={{ flex: 1, padding: '8px 10px', borderRadius: 10, border: '1px solid var(--line)' }}
                        />
                        <button
                          className="btn btn-mint btn-sm"
                          data-tour="mark-sent-btn"
                          onClick={() => onShipOrder(selectedOrder.id, trackingDraft)}
                        >
                          <Check size={14} /> Merk som sendt
                        </button>
                      </div>
                    </div>

                    <button className="btn btn-ghost btn-sm" data-tour="packing-slip-btn" style={{ width: '100%', marginBottom: 14 }} onClick={() => setPrintPreview((p) => !p)}>
                      <Printer size={14} /> {printPreview ? 'Skjul pakkseddel' : 'Forhåndsvis pakkseddel'}
                    </button>

                    {printPreview && (
                      <div style={{ border: '1px dashed var(--teal)', borderRadius: 12, padding: 12, marginBottom: 14, background: '#fafdfb', fontSize: '0.8rem' }}>
                        <strong>PAKKSEDDEL — Vaskmedmeg</strong>
                        <div>Til: {selectedOrder.customer.name}, {selectedOrder.customer.address}</div>
                        <div>Sporing: {selectedOrder.trackingNumber || trackingDraft} ({selectedOrder.carrier})</div>
                      </div>
                    )}

                    <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: 6 }}>Tidslinje</div>
                    {selectedOrder.timeline.map((ev, i) => (
                      <div key={i} style={{ fontSize: '0.8rem', color: 'var(--ink-soft)', padding: '4px 0' }}>
                        <strong>{ev.at}</strong> — {ev.text}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {subPage === 'customers' && (
          <div className="card">
            <div className="card-title-row">
              <h2>Kunder & Segmenter ({customers.length})</h2>
              <span className="delta-up">Gjentakelsesrate: 78%</span>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Kunde</th>
                  <th>Segmenter</th>
                  <th>Ordrer</th>
                  <th>Livstidsverdi</th>
                  <th>App & Poeng</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c, idx) => (
                  <tr
                    key={c.id}
                    className="clickable"
                    data-tour={idx === 0 ? 'first-customer-row' : undefined}
                    onClick={() => setSelectedCustomerId(c.id)}
                  >
                    <td>
                      <strong>{c.name}</strong>
                      <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>{c.email} • {c.city}</div>
                    </td>
                    <td>
                      {c.segments.map((s) => (
                        <span key={s} className={`seg-tag ${s === 'VIP' ? 'vip' : ''}`}>{s}</span>
                      ))}
                    </td>
                    <td>{c.orders}</td>
                    <td><strong>{c.totalSpent.toLocaleString('nb-NO')} kr</strong></td>
                    <td>
                      {c.appUser ? (
                        <span>
                          🔥 {c.streak}d • <strong style={{ color: 'var(--teal)' }}>{c.points}p</strong>
                        </span>
                      ) : (
                        'Kun butikk'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {selectedCustomer && (
              <div className="drawer-backdrop" onClick={() => setSelectedCustomerId(null)}>
                <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
                  <div className="drawer-head">
                    <h2>{selectedCustomer.name}</h2>
                    <button className="pill-btn" onClick={() => setSelectedCustomerId(null)}><X size={15} /></button>
                  </div>
                  <div className="drawer-body">
                    <div style={{ marginBottom: 12 }}>
                      {selectedCustomer.segments.map((s) => (
                        <span key={s} className={`seg-tag ${s === 'VIP' ? 'vip' : ''}`}>{s}</span>
                      ))}
                      {selectedCustomer.tier && <span className="seg-tag vip">{selectedCustomer.tier}</span>}
                    </div>
                    <div className="totals-box">
                      <div className="totals-line"><span>Totalt handlet (LTV)</span><strong>{selectedCustomer.totalSpent.toLocaleString('nb-NO')} kr</strong></div>
                      <div className="totals-line"><span>Antall ordrer</span><strong>{selectedCustomer.orders}</strong></div>
                      <div className="totals-line"><span>Snittordre</span><strong>{selectedCustomer.aov} kr</strong></div>
                      <div className="totals-line"><span>Poengsaldo</span><strong style={{ color: 'var(--teal)' }}>🔥 {selectedCustomer.points || 0} poeng</strong></div>
                      <div className="totals-line"><span>Mobilapp-streak</span><strong>{selectedCustomer.appUser ? `${selectedCustomer.streak} dager (${selectedCustomer.tier})` : 'Ikke koblet'}</strong></div>
                    </div>
                    <p style={{ fontSize: '0.84rem', color: 'var(--ink-soft)' }}>
                      {selectedCustomer.email}<br />{selectedCustomer.phone} • {selectedCustomer.city}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {subPage === 'marketing' && (
          <div className="marketing-split">
            <div className="card">
              <div className="card-title-row">
                <div>
                  <h2>Blogg (SEO-artikler)</h2>
                  <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                    Organisk trafikk fra Google koblet rett til produktene dine
                  </span>
                </div>
                <span className="delta-up">11 090 visninger / mnd</span>
              </div>

              {INITIAL_BLOG_POSTS.map((post) => (
                <div className="blog-row" key={post.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <span className="seg-tag">{post.category}</span>
                    <span className={post.status === 'Publisert' ? 'ok-stock-badge' : 'soft-tag'}>
                      {post.status}
                    </span>
                  </div>
                  <strong style={{ fontSize: '0.92rem', display: 'block', marginBottom: 4 }}>{post.title}</strong>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--muted)' }}>
                    <span>SEO-score: <strong style={{ color: 'var(--teal)' }}>{post.seoScore}/100</strong> • Koblet: {post.linkedProduct}</span>
                    <span>{post.views > 0 ? `${post.views.toLocaleString('nb-NO')} lesere` : post.updatedAt}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="card">
              <div className="card-title-row">
                <div>
                  <h2>Nyhetsbrev ({INITIAL_NEWSLETTER.provider})</h2>
                  <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                    Integrert e-postmarkedsføring rett fra Web Admin
                  </span>
                </div>
                <span className="live-pill">
                  <span className="pulse-dot" /> Brevo tilkoblet
                </span>
              </div>

              <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: 12 }}>
                <div className="kpi-card" style={{ padding: '10px 12px' }}>
                  <div className="kpi-label">Abonnenter</div>
                  <div className="kpi-value" style={{ fontSize: '1.15rem' }}>{INITIAL_NEWSLETTER.subscribers.toLocaleString('nb-NO')}</div>
                </div>
                <div className="kpi-card" style={{ padding: '10px 12px' }}>
                  <div className="kpi-label">Åpningsrate</div>
                  <div className="kpi-value" style={{ fontSize: '1.15rem' }}>{INITIAL_NEWSLETTER.openRate}</div>
                </div>
                <div className="kpi-card" style={{ padding: '10px 12px' }}>
                  <div className="kpi-label">Klikkrate</div>
                  <div className="kpi-value" style={{ fontSize: '1.15rem' }}>{INITIAL_NEWSLETTER.clickRate}</div>
                </div>
              </div>

              <div className="brevo-preview-box">
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--teal)', textTransform: 'uppercase', marginBottom: 4 }}>
                  Neste kampanje • {INITIAL_NEWSLETTER.segment}
                </div>
                <strong style={{ display: 'block', marginBottom: 6 }}>{INITIAL_NEWSLETTER.subject}</strong>
                <p style={{ margin: 0, color: 'var(--ink-soft)', lineHeight: 1.45 }}>
                  {INITIAL_NEWSLETTER.preview}
                </p>
              </div>

              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  data-tour="newsletter-test-btn"
                  className="btn btn-mint"
                  style={{ flex: 1 }}
                  onClick={() => onSendTestNewsletter && onSendTestNewsletter()}
                >
                  <Send size={14} /> Send test til meg
                </button>
                <button type="button" className="btn btn-ghost">
                  Planlegg utsendelse
                </button>
              </div>
            </div>
          </div>
        )}

        {subPage === 'templates' && (
          <div className="card">
            <div className="card-title-row">
              <div>
                <h2>App Ukesmaler (Vaskeplan-synk)</h2>
                <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                  Styr ukentlige vaskerutiner og produktanbefalinger direkte i mobilappen
                </span>
              </div>
              <span className="live-pill">
                <SlidersHorizontal size={13} /> Synkronisert med iOS & Android
              </span>
            </div>

            <div className="template-cards">
              {INITIAL_WEEK_TEMPLATES.map((tpl, idx) => {
                const selected = selectedTemplateId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    data-tour={`template-week-${idx + 1}`}
                    className={`discount-card ${selected ? 'active' : ''}`}
                    style={{ cursor: 'pointer', background: selected ? '#f5fbf8' : '#fff' }}
                    onClick={() => setSelectedTemplateId(tpl.id)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="promo-tag">{tpl.week}</span>
                      <span style={{ fontSize: '0.75rem', color: 'var(--muted)', fontWeight: 600 }}>
                        {tpl.activeUsers.toLocaleString('nb-NO')} aktive brukere
                      </span>
                    </div>
                    <strong style={{ fontSize: '1rem' }}>{tpl.room}</strong>
                    <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                      {tpl.tasksCount} oppgaver • ca. {tpl.estMinutes} min • Koblet produkt:{' '}
                      <strong style={{ color: 'var(--teal)' }}>{tpl.linkedProduct}</strong>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                      {tpl.tasks.map((task) => (
                        <div key={task} style={{ fontSize: '0.78rem', color: 'var(--ink-soft)', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <Check size={13} color="var(--teal)" /> {task}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
