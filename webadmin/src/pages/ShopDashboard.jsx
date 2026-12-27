import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatCurrency, getShopOverview } from '../lib/api.js';
import { useI18n } from '../context/I18nContext.jsx';
import { Box, Chart, ShoppingBag, Sparkle } from '../components/Icons.jsx';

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

export default function ShopDashboard() {
  const { locale, orderStatusLabel, t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState({ products: [], orders: [], events: [] });

  useEffect(() => {
    let alive = true;
    getShopOverview()
      .then((overview) => alive && setData(overview))
      .catch((e) => alive && setError(e.message ?? t('shopDashboard.loadError')))
      .finally(() => alive && setLoading(false));

    return () => {
      alive = false;
    };
  }, []);

  const stats = useMemo(() => {
    const activeProducts = data.products.filter((p) => p.active).length;
    const lowStock = data.products.filter((p) => p.active && p.inventory <= 5).length;
    const revenue = data.orders
      .filter((order) => order.status !== 'cancelled')
      .reduce((sum, order) => sum + order.total, 0);
    const pending = data.orders.filter((order) => ['new', 'processing'].includes(order.status)).length;
    const average = data.orders.length ? revenue / data.orders.length : 0;

    return [
      {
        label: t('shopDashboard.stats.revenue'),
        val: formatCurrency(revenue),
        icon: Chart,
        grad: 'linear-gradient(135deg,#72c0b3,#23767b)',
      },
      {
        label: t('shopDashboard.stats.orders'),
        val: data.orders.length,
        icon: ShoppingBag,
        grad: 'linear-gradient(135deg,#add8e6,#72c0b3)',
      },
      {
        label: t('shopDashboard.stats.activeProducts'),
        val: activeProducts,
        icon: Box,
        grad: 'linear-gradient(135deg,#8ec9e6,#23767b)',
      },
      {
        label: t('shopDashboard.stats.lowStockOpen'),
        val: `${lowStock} / ${pending}`,
        icon: Sparkle,
        grad: 'linear-gradient(135deg,#e18178,#d96a5f)',
      },
      {
        label: t('shopDashboard.stats.averageOrder'),
        val: formatCurrency(average),
        icon: Chart,
        grad: 'linear-gradient(135deg,#9ecfb1,#6B8F71)',
      },
      {
        label: t('shopDashboard.stats.events'),
        val: data.events.length,
        icon: Sparkle,
        grad: 'linear-gradient(135deg,#0e1b4d,#23767b)',
      },
    ];
  }, [data]);

  const bestSellers = useMemo(() => {
    const map = new Map();
    data.orders.forEach((order) => {
      if (order.status === 'cancelled') return;
      order.items.forEach((item) => {
        const current = map.get(item.productId) ?? {
          id: item.productId,
          title: item.title,
          qty: 0,
          revenue: 0,
        };
        current.qty += Number(item.qty ?? 0);
        current.revenue += Number(item.lineTotal ?? 0);
        map.set(item.productId, current);
      });
    });
    return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  }, [data.orders]);

  if (loading) {
    return (
      <div className="center-state">
        <div>
          <div className="spinner" />
          <p>{t('shopDashboard.loading')}</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="card card-pad">
        <div className="alert">{error}</div>
      </div>
    );
  }

  return (
    <>
      <div className="stat-grid shop-stat-grid">
        {stats.map(({ label, val, icon: Icon, grad }) => (
          <div className="stat" key={label}>
            <div className="stat-icon" style={{ background: grad }}>
              <Icon width={22} height={22} />
            </div>
            <div className="stat-val">{val}</div>
            <div className="stat-label">{label}</div>
          </div>
        ))}
      </div>

      <div className="dash-grid shop-dash-grid">
        <div className="card">
          <div className="card-head">
            <div>
              <h3>{t('shopDashboard.latestOrders')}</h3>
              <p>{t('shopDashboard.latestOrdersSubtitle')}</p>
            </div>
            <Link to="/orders" className="btn btn-ghost btn-sm">{t('shopDashboard.allOrders')}</Link>
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>{t('shopDashboard.headers.customer')}</th>
                  <th>{t('shopDashboard.headers.status')}</th>
                  <th>{t('shopDashboard.headers.total')}</th>
                  <th>{t('shopDashboard.headers.date')}</th>
                </tr>
              </thead>
              <tbody>
                {data.orders.slice(0, 6).map((order) => (
                  <tr key={order.id}>
                    <td>
                      <strong>{order.customer?.name ?? '—'}</strong>
                      <div className="muted">{order.customer?.email ?? ''}</div>
                    </td>
                    <td><span className={`badge status-${order.status}`}>{orderStatusLabel(order.status)}</span></td>
                    <td>{formatCurrency(order.total)}</td>
                    <td>{fmtDate(order.createdAtMillis, locale)}</td>
                  </tr>
                ))}
                {data.orders.length === 0 && (
                  <tr>
                    <td colSpan="4" className="muted">{t('shopDashboard.noOrdersYet')}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h3>{t('shopDashboard.bestSellers')}</h3>
              <p>{t('shopDashboard.bestSellersSubtitle')}</p>
            </div>
            <Link to="/products" className="btn btn-ghost btn-sm">{t('shopDashboard.productsLink')}</Link>
          </div>
          <div className="card-pad">
            {bestSellers.length === 0 ? (
              <p className="muted">{t('shopDashboard.noBestsellersYet')}</p>
            ) : (
              <div className="rank-list">
                {bestSellers.map((item, index) => (
                  <div className="rank-item" key={item.id}>
                    <span>{index + 1}</span>
                    <div>
                      <strong>{item.title}</strong>
                      <p>{t('shopDashboard.soldUnitsRevenue', { qty: item.qty, revenue: formatCurrency(item.revenue) })}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
