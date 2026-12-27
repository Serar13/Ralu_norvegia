import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  clearDemoShopOrders,
  formatCurrency,
  seedDemoShopOrders,
} from '../lib/api.js';
import {
  bulkUpdateShopOrderStatus,
  CARRIERS,
  listRichShopOrders,
  updateShopOrder,
} from '../lib/shopAnalyticsApi.js';
import { downloadCsv, startOfDayMs } from '../lib/shopAnalytics.js';
import { ORDER_STATUSES } from '../lib/constants.js';
import { useAnalyticsI18n } from '../lib/analyticsI18n.js';
import { Check, Plus, Refresh, Search, Trash, X } from '../components/Icons.jsx';
import '../styles/analytics.css';

function fmtDate(ms, locale) {
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function paymentMethodLabel(method, at) {
  const m = String(method ?? '').toLowerCase();
  if (m.includes('vipps')) return at('dash.payments.vipps');
  if (m.includes('stripe') || m.includes('card') || m.includes('kort')) return at('dash.payments.card');
  if (m.includes('klarna')) return at('dash.payments.klarna');
  if (m.includes('bank')) return at('dash.payments.bank');
  return method || '—';
}

function normalisePayStatus(status) {
  const s = String(status ?? '').toLowerCase();
  if (s === 'paid' || s === 'captured' || s === 'succeeded') return 'paid';
  if (s === 'failed' || s === 'refunded' || s === 'cancelled') return 'failed';
  return 'pending';
}

export default function Orders() {
  const { locale, orderStatusLabel, t, at } = useAnalyticsI18n();
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [orders, setOrders] = useState([]);

  // Filters & sorting
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchText, setSearchText] = useState('');
  const [dateFilter, setDateFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkStatus, setBulkStatus] = useState('processing');

  // Detail drawer state
  const [activeOrderId, setActiveOrderId] = useState(null);
  const [carrierDraft, setCarrierDraft] = useState('Posten');
  const [trackingDraft, setTrackingDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [drawerFeedback, setDrawerFeedback] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setOrders(await listRichShopOrders());
    } catch (e) {
      setError(e.message ?? t('orders.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const activeOrder = useMemo(
    () => orders.find((o) => o.id === activeOrderId) ?? null,
    [orders, activeOrderId],
  );

  useEffect(() => {
    if (!activeOrder) return;
    setCarrierDraft(activeOrder.carrier || 'Posten');
    setTrackingDraft(activeOrder.trackingNumber || '');
    setNoteDraft(activeOrder.internalNote || '');
    setDrawerFeedback('');
  }, [activeOrder]);

  // Pre-status filtered list (so status chip counts reflect search/date/payment filters)
  const baseFiltered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const now = Date.now();
    const todayStart = startOfDayMs(now);
    const dayMs = 86400000;

    return orders.filter((order) => {
      if (q) {
        const hay = [
          order.id,
          order.customer?.name,
          order.customer?.email,
          order.customer?.phone,
          order.customer?.address,
          order.trackingNumber,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (dateFilter !== 'all' && order.createdAtMillis) {
        if (dateFilter === 'today' && order.createdAtMillis < todayStart) return false;
        if (dateFilter === '7d' && order.createdAtMillis < now - 7 * dayMs) return false;
        if (dateFilter === '30d' && order.createdAtMillis < now - 30 * dayMs) return false;
        if (dateFilter === '90d' && order.createdAtMillis < now - 90 * dayMs) return false;
      } else if (dateFilter !== 'all' && !order.createdAtMillis) {
        return false;
      }

      if (paymentFilter !== 'all') {
        const ps = normalisePayStatus(order.paymentStatus);
        if (ps !== paymentFilter) return false;
      }

      return true;
    });
  }, [orders, searchText, dateFilter, paymentFilter]);

  const statusCounts = useMemo(() => {
    const counts = { all: baseFiltered.length };
    ORDER_STATUSES.forEach((s) => {
      counts[s.value] = baseFiltered.filter((o) => o.status === s.value).length;
    });
    return counts;
  }, [baseFiltered]);

  const visible = useMemo(() => {
    return baseFiltered
      .filter((o) => statusFilter === 'all' || o.status === statusFilter)
      .sort((a, b) => {
        if (sortBy === 'oldest') return (a.createdAtMillis ?? 0) - (b.createdAtMillis ?? 0);
        if (sortBy === 'highest') return b.total - a.total;
        if (sortBy === 'lowest') return a.total - b.total;
        return (b.createdAtMillis ?? 0) - (a.createdAtMillis ?? 0);
      });
  }, [baseFiltered, statusFilter, sortBy]);

  function flashDrawerFeedback() {
    setDrawerFeedback(at('orders.drawer.savedFeedback'));
    window.setTimeout(() => setDrawerFeedback(''), 2200);
  }

  async function changeStatus(order, status) {
    setBusyId(order.id);
    setError('');
    try {
      await updateShopOrder(
        order.id,
        { status },
        {
          type: 'status',
          text: at('orders.timelineEvents.statusChanged', { status: orderStatusLabel(status) }),
        },
      );
      await load();
      if (activeOrderId === order.id) flashDrawerFeedback();
    } catch (e) {
      setError(e.message ?? t('orders.loadError'));
    } finally {
      setBusyId('');
    }
  }

  async function handleBulkApply() {
    const ids = [...selectedIds];
    if (!ids.length) return;
    setBusyId('bulk');
    setError('');
    try {
      await bulkUpdateShopOrderStatus(
        ids,
        bulkStatus,
        at('orders.timelineEvents.statusChanged', { status: orderStatusLabel(bulkStatus) }),
      );
      setSelectedIds(new Set());
      await load();
    } catch (e) {
      setError(e.message ?? t('orders.loadError'));
    } finally {
      setBusyId('');
    }
  }

  async function handleSaveTracking(markSent = false) {
    if (!activeOrder) return;
    setBusyId(activeOrder.id);
    setError('');
    try {
      const patch = {
        carrier: carrierDraft,
        trackingNumber: trackingDraft.trim(),
      };
      if (markSent) patch.status = 'sent';

      const text = markSent
        ? at('orders.timelineEvents.markedSent', {
            carrier: carrierDraft,
            tracking: trackingDraft.trim() || '—',
          })
        : at('orders.timelineEvents.trackingUpdated', {
            carrier: carrierDraft,
            tracking: trackingDraft.trim() || '—',
          });

      await updateShopOrder(activeOrder.id, patch, {
        type: markSent ? 'status' : 'shipping',
        text,
      });
      await load();
      flashDrawerFeedback();
    } catch (e) {
      setError(e.message ?? t('orders.loadError'));
    } finally {
      setBusyId('');
    }
  }

  async function handleSaveNote() {
    if (!activeOrder) return;
    setBusyId(activeOrder.id);
    setError('');
    try {
      await updateShopOrder(
        activeOrder.id,
        { internalNote: noteDraft.trim() },
        { type: 'note', text: at('orders.timelineEvents.noteUpdated') },
      );
      await load();
      flashDrawerFeedback();
    } catch (e) {
      setError(e.message ?? t('orders.loadError'));
    } finally {
      setBusyId('');
    }
  }

  async function handleSeedDemo() {
    setBusyId('seed');
    setError('');
    try {
      await seedDemoShopOrders();
      await load();
    } catch (e) {
      setError(e.message ?? t('orders.seedDemoError'));
    } finally {
      setBusyId('');
    }
  }

  async function handleClearDemo() {
    if (!window.confirm(t('orders.clearDemoConfirm'))) return;
    setBusyId('clear');
    setError('');
    try {
      await clearDemoShopOrders();
      setSelectedIds(new Set());
      await load();
    } catch (e) {
      setError(e.message ?? t('orders.clearDemoError'));
    } finally {
      setBusyId('');
    }
  }

  function toggleSelect(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAllVisible() {
    const allSelected = visible.length > 0 && visible.every((o) => selectedIds.has(o.id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visible.map((o) => o.id)));
    }
  }

  function handleExportCsv() {
    const headers = [
      'Order ID',
      'Date',
      'Customer',
      'Email',
      'Phone',
      'Address',
      'Status',
      'Payment Method',
      'Payment Status',
      'Subtotal',
      'Discounts',
      'Shipping',
      'Total',
      'Carrier',
      'Tracking',
      'Needs Review',
    ];
    const rows = visible.map((o) => [
      o.id,
      o.createdAtMillis ? new Date(o.createdAtMillis).toISOString() : '',
      o.customer?.name ?? '',
      o.customer?.email ?? '',
      o.customer?.phone ?? '',
      o.customer?.address ?? '',
      o.status,
      o.paymentMethod ?? '',
      o.paymentStatus ?? '',
      o.subtotal,
      o.discountTotal,
      o.shipping,
      o.total,
      o.carrier ?? '',
      o.trackingNumber ?? '',
      o.needsReview ? 'YES' : 'NO',
    ]);
    downloadCsv('vaskmedmeg-orders.csv', headers, rows);
  }

  const allVisibleSelected = visible.length > 0 && visible.every((o) => selectedIds.has(o.id));

  return (
    <div className="an-page">
      <div className="section-actions">
        <p className="muted">{t('orders.intro')}</p>
        <div className="action-row">
          <button className="btn btn-ghost btn-sm" onClick={load} disabled={loading || busyId !== ''}>
            <Refresh width={16} height={16} /> {t('common.refresh')}
          </button>
          <button className="btn btn-primary btn-sm" onClick={handleExportCsv}>
            {at('exportCsv')}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={handleSeedDemo} disabled={busyId !== ''}>
            <Plus width={16} height={16} /> {t('orders.seedDemo')}
          </button>
          <button className="btn btn-danger btn-sm" onClick={handleClearDemo} disabled={busyId !== ''}>
            <Trash width={16} height={16} /> {t('orders.clearDemo')}
          </button>
        </div>
      </div>

      {/* Search, Date, Payment & Sort Bar */}
      <div className="an-filter-bar">
        <div className="an-search-box">
          <Search width={17} height={17} />
          <input
            type="search"
            className="input"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={at('orders.searchPlaceholder')}
          />
        </div>

        <select className="input" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)}>
          <option value="all">{at('orders.dateAll')}</option>
          <option value="today">{at('orders.dateToday')}</option>
          <option value="7d">{at('orders.date7d')}</option>
          <option value="30d">{at('orders.date30d')}</option>
          <option value="90d">{at('orders.date90d')}</option>
        </select>

        <select className="input" value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value)}>
          <option value="all">{at('orders.paymentAll')}</option>
          <option value="paid">{at('orders.paymentPaid')}</option>
          <option value="pending">{at('orders.paymentPending')}</option>
          <option value="failed">{at('orders.paymentFailed')}</option>
        </select>

        <select className="input" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
          <option value="newest">{at('orders.sortNewest')}</option>
          <option value="oldest">{at('orders.sortOldest')}</option>
          <option value="highest">{at('orders.sortHighest')}</option>
          <option value="lowest">{at('orders.sortLowest')}</option>
        </select>
      </div>

      {/* Status Filter Chips with Counts */}
      <div className="chip-row shop-filter-row" style={{ alignItems: 'center' }}>
        <button
          className={`chip ${statusFilter === 'all' ? 'active' : ''}`}
          onClick={() => setStatusFilter('all')}
        >
          {orderStatusLabel('all')}
          <span className="an-chip-count">{statusCounts.all ?? 0}</span>
        </button>
        {ORDER_STATUSES.map((status) => (
          <button
            key={status.value}
            className={`chip ${statusFilter === status.value ? 'active' : ''}`}
            onClick={() => setStatusFilter(status.value)}
          >
            {orderStatusLabel(status.value)}
            <span className="an-chip-count">{statusCounts[status.value] ?? 0}</span>
          </button>
        ))}

        {visible.length > 0 && (
          <label
            style={{
              marginLeft: 'auto',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              fontSize: '0.85rem',
              color: 'var(--ink-soft)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              className="an-order-check"
              checked={allVisibleSelected}
              onChange={toggleSelectAllVisible}
            />
            {at('orders.selectAll')}
          </label>
        )}
      </div>

      {error && <div className="alert">{error}</div>}

      {loading ? (
        <div style={{ display: 'grid', gap: 12 }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div className="an-skeleton" key={i} style={{ height: 86 }} />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="card center-state">
          <div>
            <div className="empty-emoji">📦</div>
            <p>{t('orders.noOrders')}</p>
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {visible.map((order) => {
            const isSelected = selectedIds.has(order.id);
            const payState = normalisePayStatus(order.paymentStatus);
            const itemCount = order.items.reduce((s, i) => s + Number(i.qty ?? 0), 0);

            return (
              <article
                key={order.id}
                className={`an-order-row-card ${order.needsReview ? 'needs-review' : ''} ${isSelected ? 'selected' : ''}`}
              >
                <input
                  type="checkbox"
                  className="an-order-check"
                  checked={isSelected}
                  onChange={() => toggleSelect(order.id)}
                  aria-label={`Select ${order.id}`}
                />

                <div className="an-order-main" onClick={() => setActiveOrderId(order.id)}>
                  <div className="an-order-title-line">
                    <strong>{order.customer?.name || t('common.unnamedCustomer')}</strong>
                    <span className="an-order-id-tag">#{order.id.slice(0, 10)}</span>
                    <span className={`badge status-${order.status}`}>
                      {orderStatusLabel(order.status)}
                    </span>
                    {order.paymentMethod && (
                      <span className={`an-pay-badge ${payState}`}>
                        {payState === 'paid'
                          ? at('orders.paymentPaid')
                          : payState === 'failed'
                            ? at('orders.paymentFailed')
                            : at('orders.paymentPending')}
                        {' · '}
                        {paymentMethodLabel(order.paymentMethod, at)}
                      </span>
                    )}
                    {order.needsReview && (
                      <span className="an-review-badge">⚠ {at('orders.needsReview')}</span>
                    )}
                  </div>

                  <div className="an-order-sub-line">
                    <span>{order.customer?.email || '—'}</span>
                    <span>·</span>
                    <span>{order.customer?.phone || '—'}</span>
                    <span>·</span>
                    <span>{at('orders.itemsSummary', { count: itemCount })}</span>
                    {order.discountCode && (
                      <>
                        <span>·</span>
                        <span style={{ color: 'var(--an-sage)', fontWeight: 600 }}>
                          🏷 {order.discountCode}
                        </span>
                      </>
                    )}
                    {order.trackingNumber && (
                      <>
                        <span>·</span>
                        <span style={{ color: 'var(--an-teal)', fontWeight: 500 }}>
                          🚚 {order.carrier || 'Posten'}: {order.trackingNumber}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="an-order-right">
                  <div className="an-order-total-col">
                    <strong>{formatCurrency(order.total)}</strong>
                    <span>{fmtDate(order.createdAtMillis, locale)}</span>
                  </div>

                  <select
                    className="input"
                    style={{ width: 'auto', padding: '7px 10px', fontSize: '0.85rem' }}
                    value={order.status}
                    disabled={busyId === order.id}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => changeStatus(order, e.target.value)}
                  >
                    {ORDER_STATUSES.map((status) => (
                      <option key={status.value} value={status.value}>
                        {orderStatusLabel(status.value)}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setActiveOrderId(order.id)}
                  >
                    {at('orders.openDetails')}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Sticky Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="an-bulk-bar">
          <strong>{at('orders.selectedCount', { count: selectedIds.size })}</strong>
          <div className="action-row">
            <select
              className="input"
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value)}
              aria-label={at('orders.bulkChangeStatus')}
            >
              {ORDER_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {orderStatusLabel(s.value)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleBulkApply}
              disabled={busyId === 'bulk'}
            >
              {at('orders.bulkApply')}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setSelectedIds(new Set())}
              aria-label={at('close')}
            >
              <X width={16} height={16} />
            </button>
          </div>
        </div>
      )}

      {/* Order Detail Slide-Over Drawer */}
      {activeOrder && (
        <div className="an-drawer-backdrop" onClick={() => setActiveOrderId(null)}>
          <aside className="an-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="an-drawer-head">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h3>{at('orders.drawer.orderId', { id: activeOrder.id.slice(0, 12) })}</h3>
                  <span className={`badge status-${activeOrder.status}`}>
                    {orderStatusLabel(activeOrder.status)}
                  </span>
                  {activeOrder.needsReview && (
                    <span className="an-review-badge">⚠ {at('orders.needsReview')}</span>
                  )}
                </div>
                <p className="muted" style={{ marginTop: 4 }}>
                  {fmtDate(activeOrder.createdAtMillis, locale)}
                </p>
              </div>
              <div className="action-row">
                {drawerFeedback && (
                  <span className="an-toast">
                    <Check width={14} height={14} /> {drawerFeedback}
                  </span>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => window.print()}
                >
                  🖨 {at('orders.drawer.printSlip')}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setActiveOrderId(null)}
                  aria-label={at('close')}
                >
                  <X width={18} height={18} />
                </button>
              </div>
            </div>

            <div className="an-drawer-body">
              {/* Status quick change */}
              <div className="an-drawer-section">
                <h4>{at('orders.drawer.status')}</h4>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <select
                    className="input"
                    style={{ flex: 1 }}
                    value={activeOrder.status}
                    disabled={busyId === activeOrder.id}
                    onChange={(e) => changeStatus(activeOrder, e.target.value)}
                  >
                    {ORDER_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {orderStatusLabel(s.value)}
                      </option>
                    ))}
                  </select>
                  {activeOrder.status !== 'sent' && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busyId === activeOrder.id}
                      onClick={() => handleSaveTracking(true)}
                    >
                      <Check width={15} height={15} /> {at('orders.drawer.markAsSent')}
                    </button>
                  )}
                </div>
              </div>

              {/* Items + Financial Breakdown */}
              <div className="an-drawer-section">
                <h4>{at('orders.drawer.items')} ({activeOrder.items.length})</h4>
                <div style={{ display: 'grid', gap: 10 }}>
                  {activeOrder.items.map((item, idx) => (
                    <div
                      key={`${item.productId}-${idx}`}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '48px 1fr auto',
                        alignItems: 'center',
                        gap: 12,
                      }}
                    >
                      {item.image ? (
                        <img className="an-prod-thumb" style={{ width: 48, height: 48 }} src={item.image} alt="" />
                      ) : (
                        <div className="an-prod-thumb" style={{ width: 48, height: 48 }} />
                      )}
                      <div>
                        <strong style={{ fontSize: '0.92rem' }}>{item.title}</strong>
                        <div className="muted" style={{ fontSize: '0.8rem' }}>
                          {item.qty} × {formatCurrency(item.price)}
                          {item.sku ? ` · ${item.sku}` : ''}
                        </div>
                      </div>
                      <strong>{formatCurrency(item.lineTotal)}</strong>
                    </div>
                  ))}
                </div>

                <div className="an-breakdown">
                  <div className="an-breakdown-row">
                    <span>{at('orders.drawer.subtotal')}</span>
                    <span>{formatCurrency(activeOrder.subtotal)}</span>
                  </div>
                  {activeOrder.discountTotal > 0 && (
                    <div className="an-breakdown-row discount">
                      <span>
                        {at('orders.drawer.discounts')}
                        {activeOrder.discountCode ? ` (${activeOrder.discountCode})` : ''}
                      </span>
                      <span>-{formatCurrency(activeOrder.discountTotal)}</span>
                    </div>
                  )}
                  <div className="an-breakdown-row">
                    <span>{at('orders.drawer.shipping')}</span>
                    <span>
                      {activeOrder.shipping > 0
                        ? formatCurrency(activeOrder.shipping)
                        : at('orders.drawer.free')}
                    </span>
                  </div>
                  <div className="an-breakdown-row total">
                    <span>{at('orders.drawer.total')}</span>
                    <span>{formatCurrency(activeOrder.total)}</span>
                  </div>
                </div>
              </div>

              {/* Customer & Payment */}
              <div className="an-drawer-section">
                <h4>{at('orders.drawer.customer')}</h4>
                <div style={{ display: 'grid', gap: 5, fontSize: '0.9rem' }}>
                  <strong>{activeOrder.customer?.name || t('common.unnamedCustomer')}</strong>
                  <span>{activeOrder.customer?.email || '—'}</span>
                  <span>{activeOrder.customer?.phone || '—'}</span>
                  <span>{activeOrder.customer?.address || t('common.noAddress')}</span>
                </div>
                {activeOrder.customer?.note && (
                  <div
                    style={{
                      marginTop: 10,
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'var(--an-mint-tint)',
                      fontSize: '0.86rem',
                    }}
                  >
                    <strong>{at('orders.drawer.customerNote')}:</strong> {activeOrder.customer.note}
                  </div>
                )}

                <div
                  style={{
                    marginTop: 14,
                    paddingTop: 12,
                    borderTop: '1px dashed var(--line)',
                    display: 'grid',
                    gap: 4,
                    fontSize: '0.88rem',
                  }}
                >
                  <div>
                    <strong>{at('orders.drawer.payment')}:</strong>{' '}
                    {paymentMethodLabel(activeOrder.paymentMethod, at)}{' '}
                    <span className={`an-pay-badge ${normalisePayStatus(activeOrder.paymentStatus)}`}>
                      {normalisePayStatus(activeOrder.paymentStatus) === 'paid'
                        ? at('orders.drawer.paymentPaid')
                        : at('orders.drawer.paymentPending')}
                    </span>
                  </div>
                  {activeOrder.paidAtMillis && (
                    <span className="muted">
                      {at('orders.drawer.paidAt', { date: fmtDate(activeOrder.paidAtMillis, locale) })}
                    </span>
                  )}
                  {activeOrder.paymentReference && (
                    <span className="muted">
                      {at('orders.drawer.ref')}: {activeOrder.paymentReference}
                    </span>
                  )}
                </div>
              </div>

              {/* Fulfillment & Tracking */}
              <div className="an-drawer-section">
                <h4>{at('orders.drawer.fulfillment')}</h4>
                <div className="form-grid" style={{ marginBottom: 12 }}>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>{at('orders.drawer.carrier')}</label>
                    <select
                      className="input"
                      value={carrierDraft}
                      onChange={(e) => setCarrierDraft(e.target.value)}
                    >
                      {CARRIERS.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>{at('orders.drawer.trackingNumber')}</label>
                    <input
                      className="input"
                      value={trackingDraft}
                      onChange={(e) => setTrackingDraft(e.target.value)}
                      placeholder={at('orders.drawer.trackingPlaceholder')}
                    />
                  </div>
                </div>
                <div className="action-row">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busyId === activeOrder.id}
                    onClick={() => handleSaveTracking(false)}
                  >
                    {at('orders.drawer.saveTracking')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busyId === activeOrder.id}
                    onClick={() => handleSaveTracking(true)}
                  >
                    <Check width={15} height={15} /> {at('orders.drawer.markAsSent')}
                  </button>
                </div>
              </div>

              {/* Internal Note */}
              <div className="an-drawer-section">
                <h4>{at('orders.drawer.internalNote')}</h4>
                <textarea
                  className="input"
                  rows={3}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder={at('orders.drawer.internalNotePlaceholder')}
                />
                <div style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busyId === activeOrder.id}
                    onClick={handleSaveNote}
                  >
                    {at('orders.drawer.saveNote')}
                  </button>
                </div>
              </div>

              {/* Timeline */}
              <div className="an-drawer-section">
                <h4>{at('orders.drawer.timeline')}</h4>
                <div className="an-timeline">
                  {activeOrder.timeline.map((ev, idx) => (
                    <div className="an-timeline-item" key={`${ev.at}-${idx}`}>
                      <time>{fmtDate(ev.atMillis, locale)}</time>
                      <div>{ev.text}</div>
                    </div>
                  ))}
                  {activeOrder.createdAtMillis && (
                    <div className="an-timeline-item">
                      <time>{fmtDate(activeOrder.createdAtMillis, locale)}</time>
                      <div>{at('orders.timelineEvents.created')}</div>
                    </div>
                  )}
                  {!activeOrder.timeline.length && !activeOrder.createdAtMillis && (
                    <p className="muted">{at('orders.drawer.noTimeline')}</p>
                  )}
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Printable Packing Slip (hidden on screen, rendered on @media print) */}
      {activeOrder && (
        <section className="an-packing-slip" aria-hidden="true">
          <div className="an-slip-head">
            <div>
              <h1>Vaskmedmeg</h1>
              <div>{at('orders.slip.title')}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div><strong>{at('orders.slip.orderNumber')}:</strong> #{activeOrder.id}</div>
              <div><strong>{at('orders.slip.date')}:</strong> {fmtDate(activeOrder.createdAtMillis, locale)}</div>
              {activeOrder.trackingNumber && (
                <div>
                  <strong>{activeOrder.carrier || 'Posten'}:</strong> {activeOrder.trackingNumber}
                </div>
              )}
            </div>
          </div>

          <div style={{ marginBottom: 18 }}>
            <strong>{at('orders.slip.shipTo')}:</strong>
            <div>{activeOrder.customer?.name || '—'}</div>
            <div>{activeOrder.customer?.address || '—'}</div>
            <div>
              {activeOrder.customer?.phone || ''} {activeOrder.customer?.email ? `· ${activeOrder.customer.email}` : ''}
            </div>
          </div>

          <table className="an-slip-table">
            <thead>
              <tr>
                <th>{at('orders.slip.item')}</th>
                <th>{at('orders.slip.sku')}</th>
                <th>{at('orders.slip.qty')}</th>
                <th>{at('orders.slip.price')}</th>
                <th>{at('orders.slip.sum')}</th>
              </tr>
            </thead>
            <tbody>
              {activeOrder.items.map((item, idx) => (
                <tr key={idx}>
                  <td>{item.title}</td>
                  <td>{item.sku || '—'}</td>
                  <td>{item.qty}</td>
                  <td>{formatCurrency(item.price)}</td>
                  <td>{formatCurrency(item.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div style={{ textAlign: 'right', display: 'grid', gap: 4 }}>
            <div>{at('orders.drawer.subtotal')}: {formatCurrency(activeOrder.subtotal)}</div>
            {activeOrder.discountTotal > 0 && (
              <div>{at('orders.drawer.discounts')}: -{formatCurrency(activeOrder.discountTotal)}</div>
            )}
            <div>
              {at('orders.drawer.shipping')}:{' '}
              {activeOrder.shipping > 0 ? formatCurrency(activeOrder.shipping) : at('orders.drawer.free')}
            </div>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, marginTop: 4 }}>
              {at('orders.drawer.total')}: {formatCurrency(activeOrder.total)}
            </div>
          </div>

          {activeOrder.customer?.note && (
            <div style={{ marginTop: 18 }}>
              <strong>{at('orders.drawer.customerNote')}:</strong> {activeOrder.customer.note}
            </div>
          )}

          <div className="an-slip-foot">{at('orders.slip.thanks')}</div>
        </section>
      )}
    </div>
  );
}
