import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatCurrency } from '../lib/api.js';
import { listRichShopOrders } from '../lib/shopAnalyticsApi.js';
import { aggregateCustomers, downloadCsv } from '../lib/shopAnalytics.js';
import { useAnalyticsI18n } from '../lib/analyticsI18n.js';
import { Mail, Refresh, Search, X } from '../components/Icons.jsx';
import '../styles/analytics.css';

const SEGMENT_KEYS = ['all', 'vip', 'new', 'returning', 'at_risk', 'discount_hunter'];

function fmtDate(ms, locale) {
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function fmtDateTime(ms, locale) {
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function initialsOf(name, email) {
  const src = (name || email || '?').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export default function Customers() {
  const { locale, orderStatusLabel, at } = useAnalyticsI18n();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [orders, setOrders] = useState([]);

  const [queryText, setQueryText] = useState('');
  const [segment, setSegment] = useState('all');
  const [sortBy, setSortBy] = useState('spent');
  const [selectedId, setSelectedId] = useState(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setOrders(await listRichShopOrders());
    } catch (e) {
      setError(e.message ?? 'Kunne ikke laste kunder.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const { customers, summary } = useMemo(() => aggregateCustomers(orders), [orders]);

  const segmentCounts = useMemo(() => {
    const counts = { all: customers.length };
    SEGMENT_KEYS.slice(1).forEach((seg) => {
      counts[seg] = customers.filter((c) => c.segments.includes(seg)).length;
    });
    return counts;
  }, [customers]);

  const visible = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return customers
      .filter((c) => {
        if (segment !== 'all' && !c.segments.includes(segment)) return false;
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'orders') return b.orderCount - a.orderCount || b.totalSpent - a.totalSpent;
        if (sortBy === 'lastOrder') return (b.lastOrderMs ?? 0) - (a.lastOrderMs ?? 0);
        if (sortBy === 'name') return (a.name || a.email).localeCompare(b.name || b.email, locale);
        return b.totalSpent - a.totalSpent;
      });
  }, [customers, queryText, segment, sortBy, locale]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedId) ?? null,
    [customers, selectedId],
  );

  async function handleCopyEmail(email) {
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  function handleExportCsv() {
    const headers = [
      'Name',
      'Email',
      'Phone',
      'Address',
      'Segments',
      'Orders',
      'Total Spent (NOK)',
      'AOV (NOK)',
      'First Order',
      'Last Order',
    ];
    const rows = visible.map((c) => [
      c.name,
      c.email,
      c.phone,
      c.address,
      c.segments.map((s) => at(`customers.segments.${s}`)).join(' | '),
      c.orderCount,
      c.totalSpent.toFixed(2),
      c.aov.toFixed(2),
      c.firstOrderMs ? new Date(c.firstOrderMs).toISOString() : '',
      c.lastOrderMs ? new Date(c.lastOrderMs).toISOString() : '',
    ]);
    downloadCsv('vaskmedmeg-customers.csv', headers, rows);
  }

  return (
    <div className="an-page">
      <div className="an-header">
        <div className="an-header-top">
          <div className="an-header-title">
            <h2>{at('customers.title')}</h2>
            <p>{at('customers.subtitle')}</p>
          </div>
          <div className="action-row">
            <button type="button" className="btn btn-ghost btn-sm" onClick={load} disabled={loading}>
              <Refresh width={16} height={16} /> {at('refresh')}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleExportCsv}>
              {at('exportCsv')}
            </button>
          </div>
        </div>
      </div>

      {error && <div className="alert">{error}</div>}

      {/* KPI Header */}
      <div className="an-kpi-grid" style={{ marginBottom: 20 }}>
        <div className="an-kpi-card">
          <span className="an-kpi-label">{at('customers.kpis.total')}</span>
          <div className="an-kpi-value">{summary.totalCustomers.toLocaleString(locale)}</div>
        </div>
        <div className="an-kpi-card">
          <span className="an-kpi-label">{at('customers.kpis.repeatRate')}</span>
          <div className="an-kpi-value">
            {summary.repeatRate.toLocaleString(locale, { maximumFractionDigits: 1 })}%
          </div>
        </div>
        <div className="an-kpi-card">
          <span className="an-kpi-label">{at('customers.kpis.avgLtv')}</span>
          <div className="an-kpi-value">{formatCurrency(summary.avgLtv)}</div>
        </div>
        <div className="an-kpi-card">
          <span className="an-kpi-label">{at('customers.kpis.newThisMonth')}</span>
          <div className="an-kpi-value">{summary.newThisMonth.toLocaleString(locale)}</div>
        </div>
      </div>

      {/* Search + Sort */}
      <div className="an-filter-bar">
        <div className="an-search-box">
          <Search width={17} height={17} />
          <input
            type="search"
            className="input"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder={at('customers.searchPlaceholder')}
          />
        </div>
        <select
          className="input"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          aria-label={at('customers.sortLabel')}
        >
          <option value="spent">{at('customers.sorts.spent')}</option>
          <option value="orders">{at('customers.sorts.orders')}</option>
          <option value="lastOrder">{at('customers.sorts.lastOrder')}</option>
          <option value="name">{at('customers.sorts.name')}</option>
        </select>
      </div>

      {/* Segment Filter Chips */}
      <div className="chip-row shop-filter-row">
        {SEGMENT_KEYS.map((key) => (
          <button
            key={key}
            type="button"
            className={`chip ${segment === key ? 'active' : ''}`}
            onClick={() => setSegment(key)}
          >
            {at(`customers.segments.${key}`)}
            <span className="an-chip-count">{segmentCounts[key] ?? 0}</span>
          </button>
        ))}
      </div>

      {/* Customers Table */}
      {loading ? (
        <div className="card card-pad" style={{ display: 'grid', gap: 12 }}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div className="an-skeleton" key={i} style={{ height: 48 }} />
          ))}
        </div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>{at('customers.cols.customer')}</th>
                  <th>{at('customers.cols.segments')}</th>
                  <th>{at('customers.cols.orders')}</th>
                  <th>{at('customers.cols.spent')}</th>
                  <th>{at('customers.cols.aov')}</th>
                  <th>{at('customers.cols.lastOrder')}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((c) => (
                  <tr
                    key={c.id}
                    className="an-clickable-row"
                    onClick={() => setSelectedId(c.id)}
                  >
                    <td>
                      <div className="user-cell">
                        <div className="avatar">{initialsOf(c.name, c.email)}</div>
                        <div>
                          <strong>{c.name || '—'}</strong>
                          <div className="u-mail">{c.email || c.phone || '—'}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                        {c.segments.map((s) => (
                          <span className={`an-seg an-seg-${s}`} key={s}>
                            {at(`customers.segments.${s}`)}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>{c.orderCount}</td>
                    <td><strong>{formatCurrency(c.totalSpent)}</strong></td>
                    <td>{formatCurrency(c.aov)}</td>
                    <td className="muted">{fmtDate(c.lastOrderMs, locale)}</td>
                  </tr>
                ))}
                {visible.length === 0 && (
                  <tr>
                    <td colSpan="6" className="muted" style={{ textAlign: 'center', padding: 36 }}>
                      {at('customers.empty')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Customer Detail Drawer */}
      {selectedCustomer && (
        <div className="an-drawer-backdrop" onClick={() => setSelectedId(null)}>
          <aside className="an-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="an-drawer-head">
              <div className="user-cell">
                <div className="avatar" style={{ width: 46, height: 46, fontSize: '1rem' }}>
                  {initialsOf(selectedCustomer.name, selectedCustomer.email)}
                </div>
                <div>
                  <h3>{selectedCustomer.name || selectedCustomer.email || '—'}</h3>
                  <p className="muted">
                    {at('customers.drawer.since', { date: fmtDate(selectedCustomer.firstOrderMs, locale) })}
                  </p>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 6 }}>
                    {selectedCustomer.segments.map((s) => (
                      <span className={`an-seg an-seg-${s}`} key={s}>
                        {at(`customers.segments.${s}`)}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSelectedId(null)}
                aria-label={at('close')}
              >
                <X width={18} height={18} />
              </button>
            </div>

            <div className="an-drawer-body">
              {/* Stats */}
              <div className="an-drawer-stats">
                <div className="an-drawer-stat">
                  <span>{at('customers.drawer.totalSpent')}</span>
                  <strong>{formatCurrency(selectedCustomer.totalSpent)}</strong>
                </div>
                <div className="an-drawer-stat">
                  <span>{at('customers.drawer.orders')}</span>
                  <strong>{selectedCustomer.orderCount}</strong>
                </div>
                <div className="an-drawer-stat">
                  <span>{at('customers.drawer.aov')}</span>
                  <strong>{formatCurrency(selectedCustomer.aov)}</strong>
                </div>
                <div className="an-drawer-stat">
                  <span>{at('customers.drawer.discountsUsed')}</span>
                  <strong>{selectedCustomer.discountOrderCount}</strong>
                </div>
              </div>

              {/* Contact & Quick Actions */}
              <div className="an-drawer-section">
                <h4>{at('customers.drawer.contact')}</h4>
                <div style={{ display: 'grid', gap: 6, fontSize: '0.9rem', marginBottom: 14 }}>
                  <div><strong>E-post:</strong> {selectedCustomer.email || '—'}</div>
                  <div><strong>Telefon:</strong> {selectedCustomer.phone || '—'}</div>
                  <div><strong>Adresse:</strong> {selectedCustomer.address || '—'}</div>
                </div>
                <div className="action-row">
                  {selectedCustomer.email && (
                    <>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => handleCopyEmail(selectedCustomer.email)}
                      >
                        {copiedEmail ? at('copied') : at('customers.drawer.copyEmail')}
                      </button>
                      <a
                        href={`mailto:${selectedCustomer.email}`}
                        className="btn btn-primary btn-sm"
                      >
                        <Mail width={15} height={15} /> {at('customers.drawer.sendEmail')}
                      </a>
                    </>
                  )}
                  {selectedCustomer.phone && (
                    <a
                      href={`tel:${selectedCustomer.phone.replace(/\s+/g, '')}`}
                      className="btn btn-ghost btn-sm"
                    >
                      {at('customers.drawer.call')}
                    </a>
                  )}
                </div>
              </div>

              {/* Full Order History */}
              <div className="an-drawer-section">
                <h4>{at('customers.drawer.orderHistory')} ({selectedCustomer.orders.length})</h4>
                <div style={{ display: 'grid', gap: 10 }}>
                  {selectedCustomer.orders.map((order) => (
                    <div
                      key={order.id}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 11,
                        border: '1px solid var(--line)',
                        background: 'var(--surface-2)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong>#{order.id.slice(0, 10)}</strong>
                          <span className={`badge status-${order.status}`}>
                            {orderStatusLabel(order.status)}
                          </span>
                        </div>
                        <div className="muted" style={{ fontSize: '0.8rem', marginTop: 3 }}>
                          {fmtDateTime(order.createdAtMillis, locale)} ·{' '}
                          {at('customers.drawer.itemsCount', {
                            n: order.items.reduce((s, i) => s + Number(i.qty ?? 0), 0),
                          })}
                        </div>
                      </div>
                      <strong>{formatCurrency(order.total)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
