import { useEffect, useMemo, useState } from 'react';
import {
  clearDemoShopOrders,
  formatCurrency,
  listShopOrders,
  seedDemoShopOrders,
  updateShopOrderStatus,
} from '../lib/api.js';
import { ORDER_STATUSES } from '../lib/constants.js';
import { useI18n } from '../context/I18nContext.jsx';
import { Plus, Refresh, Trash } from '../components/Icons.jsx';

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

export default function Orders() {
  const { locale, orderStatusLabel, t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [orders, setOrders] = useState([]);
  const [filter, setFilter] = useState('all');

  async function load() {
    setLoading(true);
    setError('');
    try {
      setOrders(await listShopOrders());
    } catch (e) {
      setError(e.message ?? t('orders.loadError'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const visible = useMemo(
    () => orders.filter((order) => filter === 'all' || order.status === filter),
    [filter, orders],
  );

  async function changeStatus(order, status) {
    setBusyId(order.id);
    setError('');
    try {
      await updateShopOrderStatus(order.id, status);
      await load();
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
      await load();
    } catch (e) {
      setError(e.message ?? t('orders.clearDemoError'));
    } finally {
      setBusyId('');
    }
  }

  return (
    <>
      <div className="section-actions">
        <p className="muted">
          {t('orders.intro')}
        </p>
        <div className="action-row">
          <button className="btn btn-ghost" onClick={load} disabled={loading || busyId !== ''}>
            <Refresh width={18} height={18} /> {t('common.refresh')}
          </button>
          <button className="btn btn-ghost" onClick={handleSeedDemo} disabled={busyId !== ''}>
            <Plus width={18} height={18} /> {t('orders.seedDemo')}
          </button>
          <button className="btn btn-danger" onClick={handleClearDemo} disabled={busyId !== ''}>
            <Trash width={18} height={18} /> {t('orders.clearDemo')}
          </button>
        </div>
      </div>

      <div className="chip-row shop-filter-row">
        <button className={`chip ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>
          {orderStatusLabel('all')}
        </button>
        {ORDER_STATUSES.map((status) => (
          <button
            key={status.value}
            className={`chip ${filter === status.value ? 'active' : ''}`}
            onClick={() => setFilter(status.value)}
          >
            {orderStatusLabel(status.value)}
          </button>
        ))}
      </div>

      {error && <div className="alert">{error}</div>}

      {loading ? (
        <div className="center-state">
          <div>
            <div className="spinner" />
            <p>{t('orders.loading')}</p>
          </div>
        </div>
      ) : visible.length === 0 ? (
        <div className="card center-state">
          <div>
            <div className="empty-emoji">📦</div>
            <p>{t('orders.noOrders')}</p>
          </div>
        </div>
      ) : (
        <div className="order-list">
          {visible.map((order) => (
            <article className="card order-card" key={order.id}>
              <div className="order-head">
                <div>
                  <h3>{order.customer?.name || t('common.unnamedCustomer')}</h3>
                  <p>{order.customer?.email || '—'} · {order.customer?.phone || '—'}</p>
                  <p>{order.customer?.address || t('common.noAddress')}</p>
                  {order.customer?.paymentMethod && (
                    <div style={{ marginTop: 8, fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="status-badge" style={{
                        background: order.customer.paymentStatus === 'paid' ? '#e2f4ea' : '#fff0d4',
                        color: order.customer.paymentStatus === 'paid' ? '#137333' : '#b06000',
                        padding: '3.5px 9px',
                        borderRadius: 12,
                        fontSize: '0.78rem',
                        fontWeight: '500'
                      }}>
                        {order.customer.paymentStatus === 'paid' ? 'Betalt' : 'Venter på betaling'}
                      </span>
                      <span style={{ color: '#0e1b4d', fontWeight: '500' }}>
                        Betalingsmåte: {order.customer.paymentMethod === 'vipps' ? 'Vipps' : order.customer.paymentMethod === 'stripe' ? 'Kort (Stripe)' : 'Bankoverføring'}
                      </span>
                      {order.customer.paymentReference && (
                        <span style={{ color: '#67676d', fontStyle: 'italic' }}>
                          Ref: {order.customer.paymentReference}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="order-meta">
                  <strong>{formatCurrency(order.total)}</strong>
                  <span>{fmtDate(order.createdAtMillis, locale)}</span>
                  <select
                    className="input"
                    value={order.status}
                    disabled={busyId === order.id}
                    onChange={(e) => changeStatus(order, e.target.value)}
                  >
                    {ORDER_STATUSES.map((status) => (
                      <option key={status.value} value={status.value}>
                        {orderStatusLabel(status.value)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="order-lines">
                {order.items.map((item, index) => (
                  <div className="order-line" key={`${order.id}-${item.productId}-${index}`}>
                    {item.image && <img src={item.image} alt="" />}
                    <div>
                      <strong>{item.title}</strong>
                      <p>{t('orders.lineSummary', { qty: item.qty, price: formatCurrency(item.price) })}</p>
                    </div>
                    <span>{formatCurrency(item.lineTotal)}</span>
                  </div>
                ))}
              </div>

              {order.customer?.note && (
                <div className="order-note">
                  <strong>{t('common.comment')}</strong>
                  <p>{order.customer.note}</p>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
