import { useEffect, useMemo, useState } from 'react';
import {
  clearDemoShopProducts,
  deleteShopProduct,
  formatCurrency,
  listShopProducts,
  saveShopProduct,
  seedDefaultShopProducts,
} from '../lib/api.js';
import { useI18n } from '../context/I18nContext.jsx';
import { SHOP_CATEGORIES } from '../lib/constants.js';
import { Edit, Plus, Refresh, Save, Trash } from '../components/Icons.jsx';

const EMPTY = {
  id: '',
  title: '',
  subtitle: '',
  category: 'Andre produkter',
  price: 0,
  compareAt: 0,
  badge: '',
  image: '',
  href: '',
  description: '',
  details: [],
  options: [],
  sku: '',
  inventory: 0,
  active: true,
  featured: false,
  order: 99,
};

export default function Products() {
  const { categoryLabel, t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [products, setProducts] = useState([]);
  const [editing, setEditing] = useState(null);
  const [filter, setFilter] = useState('Alle');

  async function load() {
    setLoading(true);
    setError('');
    try {
      setProducts(await listShopProducts());
    } catch (e) {
      setError(e.message ?? t('products.loadError'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const visible = useMemo(
    () => products.filter((p) => filter === 'Alle' || p.category === filter),
    [filter, products],
  );

  async function handleSeed() {
    setBusy(true);
    setError('');
    try {
      await seedDefaultShopProducts();
      await load();
    } catch (e) {
      setError(e.message ?? t('products.seedError'));
    } finally {
      setBusy(false);
    }
  }

  async function handleClearDemo() {
    if (!window.confirm(t('products.clearDemoConfirm'))) return;
    setBusy(true);
    setError('');
    try {
      await clearDemoShopProducts();
      await load();
    } catch (e) {
      setError(e.message ?? t('products.clearDemoError'));
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(product) {
    setBusy(true);
    setError('');
    try {
      await saveShopProduct(product);
      setEditing(null);
      await load();
    } catch (e) {
      setError(e.message ?? t('products.saveError'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(product) {
    if (!window.confirm(t('products.deleteConfirm', { title: product.title }))) return;
    setBusy(true);
    setError('');
    try {
      await deleteShopProduct(product.id);
      await load();
    } catch (e) {
      setError(e.message ?? t('products.deleteError'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="section-actions">
        <p className="muted">
          {t('products.intro')}
        </p>
        <div className="action-row">
          <button className="btn btn-ghost" onClick={load} disabled={loading || busy}>
            <Refresh width={18} height={18} /> {t('common.refresh')}
          </button>
          <button className="btn btn-ghost" onClick={handleSeed} disabled={busy}>
            <Plus width={18} height={18} /> {t('products.seed')}
          </button>
          <button className="btn btn-danger" onClick={handleClearDemo} disabled={busy}>
            <Trash width={18} height={18} /> {t('products.clearDemo')}
          </button>
          <button className="btn btn-primary" onClick={() => setEditing({ ...EMPTY })} disabled={busy}>
            <Plus width={18} height={18} /> {t('products.newProduct')}
          </button>
        </div>
      </div>

      <div className="chip-row shop-filter-row">
        {['Alle', ...SHOP_CATEGORIES].map((category) => (
          <button
            key={category}
            className={`chip ${category === filter ? 'active' : ''}`}
            onClick={() => setFilter(category)}
          >
            {categoryLabel(category)}
          </button>
        ))}
      </div>

      {error && <div className="alert">{error}</div>}

      {loading ? (
        <div className="center-state">
          <div>
            <div className="spinner" />
            <p>{t('products.loading')}</p>
          </div>
        </div>
      ) : products.length === 0 ? (
        <div className="card center-state">
          <div>
            <div className="empty-emoji">🛍️</div>
            <p>{t('products.emptyTitle')}</p>
            <p className="muted" style={{ maxWidth: 420, margin: '6px auto 16px' }}>
              {t('products.emptyBody')}
            </p>
            <button className="btn btn-primary" onClick={handleSeed} disabled={busy}>
              <Plus width={16} height={16} /> {busy ? t('products.seeding') : t('products.seed')}
            </button>
          </div>
        </div>
      ) : (
        <div className="product-admin-grid">
          {visible.map((product) => (
            <article className="product-admin-card" key={product.id}>
              <div className="product-admin-media">
                {product.image ? <img src={product.image} alt="" /> : <span>{t('products.noImage')}</span>}
              </div>
              <div className="product-admin-body">
                <div>
                  <span className={`badge ${product.active ? 'badge-admin' : 'badge-user'}`}>
                    {product.active ? t('common.active') : t('common.hidden')}
                  </span>
                  {product.featured && <span className="badge badge-streak">{t('products.featured')}</span>}
                </div>
                <h3>{product.title}</h3>
                <p>{product.subtitle || categoryLabel(product.category)}</p>
                <div className="product-admin-price">
                  <strong>{formatCurrency(product.price)}</strong>
                  {product.compareAt > product.price && <span>{formatCurrency(product.compareAt)}</span>}
                </div>
                <div className="muted">{t('products.stockSku', { inventory: product.inventory, sku: product.sku || '—' })}</div>
                <div className="product-admin-actions">
                  <button className="btn btn-ghost btn-sm" onClick={() => setEditing(product)}>
                    <Edit width={16} height={16} /> {t('common.edit')}
                  </button>
                  <button className="btn btn-danger btn-sm" onClick={() => handleDelete(product)}>
                    <Trash width={16} height={16} /> {t('common.delete')}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {editing && (
        <ProductModal
          initial={editing}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={handleSave}
        />
      )}
    </>
  );
}

function ProductModal({ initial, busy, onClose, onSave }) {
  const { categoryLabel, t } = useI18n();
  const [form, setForm] = useState({
    ...initial,
    details: initial.details.join('\n'),
    options: initial.options.join('\n'),
  });

  function update(field) {
    return (event) => {
      const { type, checked, value } = event.target;
      setForm((current) => ({ ...current, [field]: type === 'checkbox' ? checked : value }));
    };
  }

  function submit(event) {
    event.preventDefault();
    onSave({
      ...form,
      price: Number(form.price),
      compareAt: Number(form.compareAt),
      inventory: Number(form.inventory),
      order: Number(form.order),
    });
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal product-modal" onSubmit={submit} onClick={(e) => e.stopPropagation()}>
        <h3>{initial.id ? t('products.modal.editTitle') : t('products.modal.newTitle')}</h3>
        <p className="muted" style={{ marginBottom: 18 }}>
          {t('products.modal.subtitle')}
        </p>

        <div className="form-grid">
          <div className="field">
            <label>{t('products.modal.productName')}</label>
            <input className="input" required value={form.title} onChange={update('title')} />
          </div>
          <div className="field">
            <label>{t('products.modal.subtitleLabel')}</label>
            <input className="input" value={form.subtitle} onChange={update('subtitle')} />
          </div>
          <div className="field">
            <label>{t('products.modal.category')}</label>
            <select className="input" value={form.category} onChange={update('category')}>
              {SHOP_CATEGORIES.map((category) => (
                <option key={category}>{categoryLabel(category)}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>{t('products.modal.sku')}</label>
            <input className="input" value={form.sku} onChange={update('sku')} />
          </div>
          <div className="field">
            <label>{t('products.modal.price')}</label>
            <input className="input" type="number" min="0" step="1" value={form.price} onChange={update('price')} />
          </div>
          <div className="field">
            <label>{t('products.modal.compareAt')}</label>
            <input className="input" type="number" min="0" step="1" value={form.compareAt} onChange={update('compareAt')} />
          </div>
          <div className="field">
            <label>{t('products.modal.inventory')}</label>
            <input className="input" type="number" min="0" step="1" value={form.inventory} onChange={update('inventory')} />
          </div>
          <div className="field">
            <label>{t('products.modal.order')}</label>
            <input className="input" type="number" min="1" step="1" value={form.order} onChange={update('order')} />
          </div>
        </div>

        <div className="field">
          <label>{t('products.modal.imageUrl')}</label>
          <input className="input" value={form.image} onChange={update('image')} placeholder="https://..." />
        </div>

        <div className="field">
          <label>{t('products.modal.description')}</label>
          <textarea className="input" rows={3} value={form.description} onChange={update('description')} />
        </div>

        <div className="form-grid">
          <div className="field">
            <label>{t('products.modal.details')}</label>
            <textarea className="input" rows={5} value={form.details} onChange={update('details')} />
          </div>
          <div className="field">
            <label>{t('products.modal.options')}</label>
            <textarea className="input" rows={5} value={form.options} onChange={update('options')} />
          </div>
        </div>

        <div className="form-grid compact">
          <label className="check-field">
            <input type="checkbox" checked={form.active} onChange={update('active')} />
            {t('products.modal.activeOnSite')}
          </label>
          <label className="check-field">
            <input type="checkbox" checked={form.featured} onChange={update('featured')} />
            {t('products.modal.featuredOnFrontpage')}
          </label>
          <div className="field">
            <label>{t('products.modal.saleLabel')}</label>
            <input className="input" value={form.badge} onChange={update('badge')} placeholder={t('products.modal.salePlaceholder')} />
          </div>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn btn-primary" type="submit" disabled={busy || !form.title.trim()}>
            <Save width={16} height={16} /> {busy ? t('templates.saving') : t('products.modal.saveProduct')}
          </button>
        </div>
      </form>
    </div>
  );
}
