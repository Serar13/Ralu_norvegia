import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatCurrency, seedDemoShopOrders } from '../lib/api.js';
import { fetchShopAnalyticsData } from '../lib/shopAnalyticsApi.js';
import { buildInsights, computeShopAnalytics, downloadCsv } from '../lib/shopAnalytics.js';
import { useAnalyticsI18n } from '../lib/analyticsI18n.js';
import { Plus, Refresh } from '../components/Icons.jsx';
import Sparkline from '../components/charts/Sparkline.jsx';
import TimeSeriesChart from '../components/charts/TimeSeriesChart.jsx';
import DonutChart from '../components/charts/DonutChart.jsx';
import FunnelChart from '../components/charts/FunnelChart.jsx';
import OrderHeatmap from '../components/charts/OrderHeatmap.jsx';
import HorizontalBars from '../components/charts/HorizontalBars.jsx';
import '../styles/analytics.css';

const PRESETS = ['today', 'yesterday', '7d', '30d', '90d', 'ytd', '12m', 'custom'];
const METRICS = ['revenue', 'orders', 'visitors', 'aov'];

function toIsoDate(ms) {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatCompactNum(val, isCurrency = false) {
  const n = Number(val ?? 0);
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M${isCurrency ? ' kr' : ''}`;
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k${isCurrency ? ' kr' : ''}`;
  return `${Math.round(n)}${isCurrency ? ' kr' : ''}`;
}

function formatTimeAgo(ms, nowMs, at) {
  if (!ms) return at('dash.live.noneYet');
  const diffMin = Math.max(0, Math.floor((nowMs - ms) / 60000));
  if (diffMin < 1) return at('dash.live.justNow');
  if (diffMin < 60) return at('dash.live.minsAgo', { n: diffMin });
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return at('dash.live.hoursAgo', { n: diffHours });
  return at('dash.live.daysAgo', { n: Math.floor(diffHours / 24) });
}

function DeltaBadge({ delta, at, invertColor = false }) {
  if (!delta) return null;
  if (delta.isNew) {
    return <span className="an-delta up">▲ {at('dash.newData')}</span>;
  }
  if (delta.direction === 'flat') {
    return <span className="an-delta flat">0%</span>;
  }
  const isUp = delta.direction === 'up';
  const cls = invertColor ? (isUp ? 'down' : 'up') : (isUp ? 'up' : 'down');
  return (
    <span className={`an-delta ${cls}`}>
      {isUp ? '▲' : '▼'} {Math.abs(delta.pct)}%
    </span>
  );
}

function DashboardSkeleton() {
  return (
    <div>
      <div className="an-skeleton" style={{ height: 56, marginBottom: 20 }} />
      <div className="an-kpi-grid">
        {Array.from({ length: 8 }).map((_, i) => (
          <div className="an-skeleton" key={i} style={{ height: 108 }} />
        ))}
      </div>
      <div className="an-main-row">
        <div className="an-skeleton" style={{ height: 340 }} />
        <div className="an-skeleton" style={{ height: 340 }} />
      </div>
    </div>
  );
}

export default function ShopDashboard() {
  const { locale, categoryLabel, at } = useAnalyticsI18n();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState({ products: [], orders: [], events: [] });
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [preset, setPreset] = useState('30d');
  const [customFrom, setCustomFrom] = useState(() => toIsoDate(Date.now() - 29 * 86400000));
  const [customTo, setCustomTo] = useState(() => toIsoDate(Date.now()));
  const [compare, setCompare] = useState(true);
  const [metric, setMetric] = useState('revenue');

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError('');
    try {
      const result = await fetchShopAnalyticsData();
      setData(result);
      setNowMs(Date.now());
    } catch (e) {
      setError(e.message ?? 'Kunne ikke hente analysedata.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  // Auto-refresh Live Now + data every 60s
  useEffect(() => {
    const timer = window.setInterval(() => {
      loadData(true);
    }, 60000);
    return () => window.clearInterval(timer);
  }, [loadData]);

  const analytics = useMemo(
    () =>
      computeShopAnalytics({
        products: data.products,
        orders: data.orders,
        events: data.events,
        preset,
        customFrom,
        customTo,
        locale,
        nowMs,
      }),
    [data, preset, customFrom, customTo, locale, nowMs],
  );

  const insights = useMemo(
    () => buildInsights(analytics, at, formatCurrency),
    [analytics, at],
  );

  async function handleSeedDemo() {
    setSeeding(true);
    setError('');
    try {
      await seedDemoShopOrders();
      await loadData(true);
    } catch (e) {
      setError(e.message ?? 'Kunne ikke opprette demo-ordrer.');
    } finally {
      setSeeding(false);
    }
  }

  function handleExportCsv() {
    const headers = [
      'Order ID',
      'Date',
      'Customer',
      'Email',
      'Status',
      'Payment Method',
      'Payment Status',
      'Subtotal',
      'Discount',
      'Shipping',
      'Total',
      'Units',
    ];
    const rows = analytics.periodOrders.map((o) => [
      o.id,
      o.createdAtMillis ? new Date(o.createdAtMillis).toISOString() : '',
      o.customer?.name ?? '',
      o.customer?.email ?? '',
      o.status,
      o.paymentMethod ?? '',
      o.paymentStatus ?? '',
      o.subtotal,
      o.discountTotal,
      o.shipping,
      o.total,
      o.items.reduce((s, i) => s + Number(i.qty ?? 0), 0),
    ]);
    downloadCsv(`vaskmedmeg-analytics-${preset}-${toIsoDate(nowMs)}.csv`, headers, rows);
  }

  if (loading) {
    return <DashboardSkeleton />;
  }

  const { current, deltas, series, prevSeries, live, alerts } = analytics;
  const isStoreEmpty = data.orders.length === 0;

  const kpiCards = [
    {
      key: 'revenue',
      label: at('dash.kpis.revenue'),
      value: formatCurrency(current.revenue),
      delta: deltas.revenue,
      spark: series.map((d) => d.revenue),
      color: '#23767b',
    },
    {
      key: 'orders',
      label: at('dash.kpis.orders'),
      value: current.orderCount.toLocaleString(locale),
      delta: deltas.orders,
      spark: series.map((d) => d.orders),
      color: '#72c0b3',
    },
    {
      key: 'aov',
      label: at('dash.kpis.aov'),
      value: formatCurrency(current.aov),
      delta: deltas.aov,
      spark: series.map((d) => d.aov),
      color: '#6B8F71',
    },
    {
      key: 'conversion',
      label: at('dash.kpis.conversion'),
      value: `${current.conversionRate.toLocaleString(locale, { maximumFractionDigits: 1 })}%`,
      delta: deltas.conversion,
      spark: series.map((d) => d.conversion),
      color: '#23767b',
    },
    {
      key: 'visitors',
      label: at('dash.kpis.visitors'),
      value: current.visitors.toLocaleString(locale),
      delta: deltas.visitors,
      spark: series.map((d) => d.visitors),
      color: '#72c0b3',
    },
    {
      key: 'returning',
      label: at('dash.kpis.returning'),
      value: `${current.returningRate.toLocaleString(locale, { maximumFractionDigits: 1 })}%`,
      delta: deltas.returning,
      spark: series.map((d) => d.returning),
      color: '#6B8F71',
    },
    {
      key: 'discounts',
      label: at('dash.kpis.discounts'),
      value: formatCurrency(current.discountsGiven),
      delta: deltas.discounts,
      spark: series.map((d) => d.discounts),
      color: '#9ecfb1',
    },
    {
      key: 'units',
      label: at('dash.kpis.units'),
      value: current.unitsSold.toLocaleString(locale),
      delta: deltas.units,
      spark: series.map((d) => d.units),
      color: '#23767b',
    },
  ];

  const isCurrencyMetric = metric === 'revenue' || metric === 'aov';
  const formatMetricVal = (v) =>
    isCurrencyMetric ? formatCurrency(v) : Math.round(Number(v ?? 0)).toLocaleString(locale);

  const funnelLabels = {
    visit: at('dash.funnel.steps.visit'),
    product: at('dash.funnel.steps.product'),
    cart: at('dash.funnel.steps.cart'),
    checkout: at('dash.funnel.steps.checkout'),
    purchase: at('dash.funnel.steps.purchase'),
  };

  const categoryItems = analytics.categories.map((c) => ({
    label: categoryLabel(c.category),
    value: c.revenue,
  }));

  const paymentItems = analytics.paymentMethods.map((p) => ({
    key: p.key,
    label: at(`dash.payments.${p.key}`),
    value: p.count,
    revenue: p.revenue,
  }));

  const sourceItems = analytics.trafficSources.map((s) => ({
    key: s.key,
    label: at(`dash.sources.${s.key}`),
    value: s.count,
  }));

  const deviceItems = analytics.devices.map((d) => ({
    key: d.key,
    label: at(`dash.devices.${d.key}`),
    value: d.count,
  }));

  return (
    <div className="an-page">
      {/* Header & Date Controls */}
      <div className="an-header">
        <div className="an-header-top">
          <div className="an-header-title">
            <h2>{at('dash.title')}</h2>
            <p>{at('dash.subtitle')}</p>
          </div>
          <div className="action-row">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => loadData(true)}
              disabled={refreshing}
            >
              <Refresh width={16} height={16} /> {at('refresh')}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleExportCsv}>
              {at('exportCsv')}
            </button>
          </div>
        </div>

        <div className="an-controls-bar">
          <div className="an-preset-group">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                className={`an-preset-btn ${preset === p ? 'active' : ''}`}
                onClick={() => setPreset(p)}
              >
                {at(`presets.${p}`)}
              </button>
            ))}
            {preset === 'custom' && (
              <div className="an-custom-dates">
                <input
                  type="date"
                  className="input"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  aria-label={at('from')}
                />
                <span className="muted">–</span>
                <input
                  type="date"
                  className="input"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  aria-label={at('to')}
                />
              </div>
            )}
          </div>

          <label className="an-compare-toggle">
            <input
              type="checkbox"
              checked={compare}
              onChange={(e) => setCompare(e.target.checked)}
            />
            <span>{at('comparePrev')}</span>
          </label>
        </div>
      </div>

      {error && <div className="alert">{error}</div>}

      {/* Friendly Empty State with Demo Seeder */}
      {isStoreEmpty && (
        <div className="an-empty-hero">
          <div className="empty-emoji">✨</div>
          <h3>{at('dash.emptyTitle')}</h3>
          <p>{at('dash.emptyBody')}</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSeedDemo}
            disabled={seeding}
          >
            <Plus width={18} height={18} />
            {seeding ? at('dash.seeding') : at('dash.seedCta')}
          </button>
        </div>
      )}

      {/* 8 KPI Cards */}
      <div className="an-kpi-grid">
        {kpiCards.map((kpi) => (
          <div className="an-kpi-card" key={kpi.key}>
            <div className="an-kpi-top">
              <span className="an-kpi-label">{kpi.label}</span>
              <DeltaBadge delta={kpi.delta} at={at} />
            </div>
            <div className="an-kpi-bottom">
              <div className="an-kpi-value">{kpi.value}</div>
              <Sparkline data={kpi.spark} color={kpi.color} />
            </div>
          </div>
        ))}
      </div>

      {/* Main Chart + Live Now Card */}
      <div className="an-main-row">
        <div className="card">
          <div className="card-head" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h3>{at('dash.chartTitle')}</h3>
              <p>{at('dash.chartSubtitle')}</p>
            </div>
            <div className="an-metric-tabs" role="tablist">
              {METRICS.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={metric === m}
                  className={`an-metric-tab ${metric === m ? 'active' : ''}`}
                  onClick={() => setMetric(m)}
                >
                  {at(`dash.metrics.${m}`)}
                </button>
              ))}
            </div>
          </div>
          <div className="card-pad">
            <TimeSeriesChart
              series={series}
              prevSeries={prevSeries}
              metric={metric}
              compare={compare}
              formatValue={formatMetricVal}
              formatCompact={(v) => formatCompactNum(v, isCurrencyMetric)}
              currentLabel={at('dash.currentPeriod')}
              previousLabel={at('dash.previousPeriod')}
              ordersFormatter={(n) => at('ordersCount', { count: n })}
              emptyText={at('noData')}
            />
            <div className="an-chart-legend">
              <span>
                <i className="an-dot" style={{ background: '#23767b' }} />
                {at('dash.currentPeriod')}
              </span>
              {compare && (
                <span>
                  <i className="an-dot dashed" />
                  {at('dash.previousPeriod')}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Live Now Card */}
        <aside className="an-live-card">
          <div className="an-live-head">
            <div className="an-live-title">
              <span className="an-pulse-dot" />
              {at('dash.live.title')}
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={() => loadData(true)}
              title={at('refresh')}
              disabled={refreshing}
            >
              <Refresh width={15} height={15} />
            </button>
          </div>

          <div className="an-live-hero">
            <strong>{live.activeVisitorsNow}</strong>
            <span>{at('dash.live.activeVisitors')}</span>
          </div>

          <div className="an-live-metrics">
            <div className="an-live-row">
              <span>{at('dash.live.todayRevenue')}</span>
              <strong>{formatCurrency(live.todayRevenue)}</strong>
            </div>
            <div className="an-live-row">
              <span>{at('dash.live.todayOrders')}</span>
              <strong>{live.todayOrdersCount}</strong>
            </div>
            <div className="an-live-row">
              <span>{at('dash.live.lastOrder')}</span>
              <strong>{formatTimeAgo(live.latestOrderMs, nowMs, at)}</strong>
            </div>
          </div>

          <div className="an-live-foot">{at('dash.live.autoRefresh')}</div>
        </aside>
      </div>

      {/* Insights + Action Alerts */}
      <div className="an-grid-wide">
        <div className="card">
          <div className="card-head">
            <div>
              <h3>{at('dash.insights.title')}</h3>
              <p>{at('dash.insights.subtitle')}</p>
            </div>
          </div>
          <div className="card-pad">
            <div className="an-insights-list">
              {insights.map((ins, i) => (
                <div className={`an-insight-item ${ins.tone}`} key={i}>
                  <span className="an-insight-dot" />
                  <span>{ins.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h3>{at('dash.alerts.title')}</h3>
            </div>
          </div>
          <div className="card-pad">
            <div className="an-alert-stack">
              <div className={`an-alert-box ${alerts.openOrdersCount > 0 || alerts.reviewOrdersCount > 0 ? 'warn' : ''}`}>
                <div className="an-alert-box-head">
                  <strong>{at('dash.alerts.openOrdersTitle')}</strong>
                  <Link to="/orders" className="btn btn-ghost btn-sm">
                    {at('dash.alerts.goToOrders')} →
                  </Link>
                </div>
                <p className="muted">
                  {at('dash.alerts.openOrdersDesc', { count: alerts.openOrdersCount })}
                </p>
                {alerts.reviewOrdersCount > 0 && (
                  <span className="an-review-badge">
                    ⚠ {at('dash.alerts.reviewOrdersDesc', { count: alerts.reviewOrdersCount })}
                  </span>
                )}
              </div>

              <div className={`an-alert-box ${alerts.lowStockProducts.length > 0 ? 'warn' : ''}`}>
                <div className="an-alert-box-head">
                  <strong>{at('dash.alerts.lowStockTitle')}</strong>
                  <Link to="/products" className="btn btn-ghost btn-sm">
                    {at('dash.alerts.goToProducts')} →
                  </Link>
                </div>
                {alerts.lowStockProducts.length === 0 ? (
                  <p className="muted">{at('dash.alerts.lowStockEmpty')}</p>
                ) : (
                  <div className="an-stock-pills">
                    {alerts.lowStockProducts.slice(0, 8).map((p) => (
                      <Link to="/products" className="an-stock-pill" key={p.id}>
                        {p.title}
                        <b>{at('dash.alerts.leftInStock', { n: p.inventory })}</b>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Funnel + Weekday/Hour Heatmap */}
      <div className="an-grid-2">
        <div className="card">
          <div className="card-head">
            <div>
              <h3>{at('dash.funnel.title')}</h3>
              <p>{at('dash.funnel.subtitle')}</p>
            </div>
          </div>
          <div className="card-pad">
            <FunnelChart steps={analytics.funnelSteps} labels={funnelLabels} at={at} />
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h3>{at('dash.heatmap.title')}</h3>
              <p>{at('dash.heatmap.subtitle')}</p>
            </div>
          </div>
          <div className="card-pad">
            <OrderHeatmap heatmap={analytics.heatmap} at={at} formatCurrency={formatCurrency} />
          </div>
        </div>
      </div>

      {/* Top Products + Category Donut */}
      <div className="an-grid-wide">
        <div className="card">
          <div className="card-head">
            <div>
              <h3>{at('dash.topProducts.title')}</h3>
              <p>{at('dash.topProducts.subtitle')}</p>
            </div>
            <Link to="/products" className="btn btn-ghost btn-sm">
              {at('dash.topProducts.viewAll')}
            </Link>
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>{at('dash.topProducts.product')}</th>
                  <th>{at('dash.topProducts.units')}</th>
                  <th>{at('dash.topProducts.revenue')}</th>
                  <th>{at('dash.topProducts.share')}</th>
                </tr>
              </thead>
              <tbody>
                {analytics.topProducts.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="an-prod-cell">
                        {p.image && <img className="an-prod-thumb" src={p.image} alt="" />}
                        <strong>{p.title}</strong>
                      </div>
                    </td>
                    <td>{p.qty.toLocaleString(locale)}</td>
                    <td><strong>{formatCurrency(p.revenue)}</strong></td>
                    <td>
                      <div className="an-share-bar">
                        <div className="an-share-track">
                          <div className="an-share-fill" style={{ width: `${Math.max(4, Math.round(p.share))}%` }} />
                        </div>
                        <span className="muted">{Math.round(p.share)}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
                {analytics.topProducts.length === 0 && (
                  <tr>
                    <td colSpan="4" className="muted">{at('noData')}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h3>{at('dash.categories.title')}</h3>
              <p>{at('dash.categories.subtitle')}</p>
            </div>
          </div>
          <div className="card-pad">
            <DonutChart
              items={categoryItems}
              totalLabel={at('dash.categories.total')}
              formatValue={formatCurrency}
              emptyText={at('noData')}
            />
          </div>
        </div>
      </div>

      {/* Payment Methods + Traffic Sources + Devices */}
      <div className="an-grid-3">
        <div className="card">
          <div className="card-head">
            <div>
              <h3>{at('dash.payments.title')}</h3>
              <p>{at('dash.payments.subtitle')}</p>
            </div>
          </div>
          <div className="card-pad">
            <HorizontalBars
              items={paymentItems}
              emptyText={at('noData')}
              subFormatter={(item) => `${at('ordersCount', { count: item.value })} · ${formatCurrency(item.revenue)}`}
            />
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h3>{at('dash.sources.title')}</h3>
              <p>{at('dash.sources.subtitle')}</p>
            </div>
          </div>
          <div className="card-pad">
            <HorizontalBars items={sourceItems} emptyText={at('noData')} />
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h3>{at('dash.devices.title')}</h3>
              <p>{at('dash.devices.subtitle')}</p>
            </div>
          </div>
          <div className="card-pad">
            <HorizontalBars items={deviceItems} emptyText={at('noData')} />
          </div>
        </div>
      </div>

      {/* Discount Codes Performance */}
      <div className="card">
        <div className="card-head">
          <div>
            <h3>{at('dash.discounts.title')}</h3>
            <p>{at('dash.discounts.subtitle')}</p>
          </div>
          <Link to="/discounts" className="btn btn-ghost btn-sm">
            {at('dash.discounts.manage')} →
          </Link>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{at('dash.discounts.code')}</th>
                <th>{at('dash.discounts.uses')}</th>
                <th>{at('dash.discounts.revenue')}</th>
                <th>{at('dash.discounts.given')}</th>
              </tr>
            </thead>
            <tbody>
              {analytics.discountCodes.map((d) => (
                <tr key={d.code}>
                  <td><strong>{d.code}</strong></td>
                  <td>{d.uses}</td>
                  <td>{formatCurrency(d.revenue)}</td>
                  <td style={{ color: 'var(--an-sage)', fontWeight: 600 }}>
                    -{formatCurrency(d.discountGiven)}
                  </td>
                </tr>
              ))}
              {analytics.discountCodes.length === 0 && (
                <tr>
                  <td colSpan="4" className="muted">{at('dash.discounts.none')}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
