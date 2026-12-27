import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../context/I18nContext.jsx';
import { listShopProducts } from '../lib/api.js';
import { SHOP_CATEGORIES } from '../lib/constants.js';
import {
  deleteDiscount,
  formatCountdown,
  generatePromoCode,
  getDiscountLiveStatus,
  getShippingConfig,
  listDiscounts,
  saveDiscount,
  saveShippingConfig,
  toggleDiscountActive,
} from '../lib/discountsApi.js';
import { discountsMessages } from '../lib/discountsI18n.js';
import { Check, Edit, Plus, Refresh, Save, Sparkle, Trash, X } from '../components/Icons.jsx';
import '../styles/discounts.css';

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Man..Søn

function blankDiscount() {
  return {
    id: null,
    title: '',
    kind: 'automatic',
    code: '',
    type: 'percent',
    value: 15,
    appliesTo: 'all',
    categories: [],
    productIds: [],
    minSubtotal: 0,
    startsAt: '',
    endsAt: '',
    schedule: {
      enabled: false,
      days: [5],
      from: '18:00',
      to: '22:00',
    },
    usageLimit: '',
    usedCount: 0,
    combinable: false,
    badge: '',
    active: true,
  };
}

function isoToDatetimeLocal(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function datetimeLocalToIso(value) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

function buildTemplates(m) {
  return [
    {
      key: 'happy_hour',
      label: m.tplHappyHour,
      coral: false,
      draft: {
        ...blankDiscount(),
        title: 'Fredags Happy Hour',
        kind: 'automatic',
        type: 'percent',
        value: 20,
        appliesTo: 'all',
        schedule: { enabled: true, days: [5], from: '18:00', to: '22:00' },
        badge: 'HAPPY HOUR -20%',
        active: true,
      },
    },
    {
      key: 'welcome',
      label: m.tplWelcome,
      coral: true,
      draft: {
        ...blankDiscount(),
        title: 'Velkomstkode 10%',
        kind: 'code',
        code: 'VELKOMMEN10',
        type: 'percent',
        value: 10,
        appliesTo: 'all',
        schedule: { enabled: false, days: [], from: '18:00', to: '22:00' },
        badge: 'VELKOMMEN -10%',
        active: true,
      },
    },
    {
      key: 'free_shipping',
      label: m.tplFreeShipping,
      coral: false,
      draft: {
        ...blankDiscount(),
        title: 'Fri frakt over 599 kr',
        kind: 'automatic',
        type: 'free_shipping',
        value: 0,
        minSubtotal: 599,
        appliesTo: 'all',
        schedule: { enabled: false, days: [], from: '00:00', to: '23:59' },
        badge: 'FRI FRAKT',
        active: true,
      },
    },
    {
      key: 'weekend',
      label: m.tplWeekend,
      coral: false,
      draft: {
        ...blankDiscount(),
        title: 'Helgetilbud -15%',
        kind: 'automatic',
        type: 'percent',
        value: 15,
        appliesTo: 'all',
        schedule: { enabled: true, days: [6, 0], from: '00:00', to: '23:59' },
        badge: 'HELGETILBUD -15%',
        active: true,
      },
    },
  ];
}

export default function Discounts() {
  const { language } = useI18n();
  const m = discountsMessages[language] || discountsMessages.no;

  const [discounts, setDiscounts] = useState([]);
  const [products, setProducts] = useState([]);
  const [shipping, setShipping] = useState({ shippingFee: 79, freeShippingThreshold: 599 });
  const [shippingSaving, setShippingSaving] = useState(false);
  const [shippingSaved, setShippingSaved] = useState(false);

  const [tab, setTab] = useState('all'); // 'all' | 'automatic' | 'code'
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState({ type: '', text: '' });
  const [copiedId, setCopiedId] = useState(null);
  const [now, setNow] = useState(() => new Date());

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState(blankDiscount);
  const [modalError, setModalError] = useState('');
  const [productSearch, setProductSearch] = useState('');

  async function loadAll() {
    setLoading(true);
    try {
      const [discList, prodList, shipCfg] = await Promise.all([
        listDiscounts(),
        listShopProducts().catch(() => []),
        getShippingConfig().catch(() => ({ shippingFee: 79, freeShippingThreshold: 599 })),
      ]);
      setDiscounts(discList);
      setProducts(prodList);
      setShipping(shipCfg);
    } catch (err) {
      console.error('Failed to load discounts:', err);
      setBanner({ type: 'error', text: m.errGeneric });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  // 1-second ticker for live Happy Hour countdowns in Europe/Oslo time
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const templates = useMemo(() => buildTemplates(m), [m]);

  const enriched = useMemo(
    () =>
      discounts.map((d) => ({
        ...d,
        live: getDiscountLiveStatus(d, now),
      })),
    [discounts, now],
  );

  const kpis = useMemo(() => {
    const activeAutomatic = enriched.filter((d) => d.kind === 'automatic' && d.active && d.live.status !== 'expired').length;
    const activeCodes = enriched.filter((d) => d.kind === 'code' && d.active && d.live.status !== 'expired').length;
    const totalUsed = enriched.reduce((sum, d) => sum + Number(d.usedCount || 0), 0);
    return { activeAutomatic, activeCodes, totalUsed };
  }, [enriched]);

  const counts = useMemo(
    () => ({
      all: enriched.length,
      automatic: enriched.filter((d) => d.kind === 'automatic').length,
      code: enriched.filter((d) => d.kind === 'code').length,
    }),
    [enriched],
  );

  const visible = useMemo(() => {
    if (tab === 'automatic') return enriched.filter((d) => d.kind === 'automatic');
    if (tab === 'code') return enriched.filter((d) => d.kind === 'code');
    return enriched;
  }, [enriched, tab]);

  function openNewModal(initialDraft = null) {
    const base = initialDraft || blankDiscount();
    setDraft({
      ...base,
      startsAt: isoToDatetimeLocal(base.startsAt),
      endsAt: isoToDatetimeLocal(base.endsAt),
      usageLimit: base.usageLimit != null ? String(base.usageLimit) : '',
    });
    setModalError('');
    setProductSearch('');
    setModalOpen(true);
  }

  function openEditModal(item) {
    setDraft({
      ...item,
      startsAt: isoToDatetimeLocal(item.startsAt),
      endsAt: isoToDatetimeLocal(item.endsAt),
      usageLimit: item.usageLimit != null ? String(item.usageLimit) : '',
      schedule: {
        enabled: item.schedule?.enabled === true,
        days: Array.isArray(item.schedule?.days) ? [...item.schedule.days] : [5],
        from: item.schedule?.from || '18:00',
        to: item.schedule?.to || '22:00',
      },
    });
    setModalError('');
    setProductSearch('');
    setModalOpen(true);
  }

  async function handleSaveShipping(e) {
    e.preventDefault();
    setShippingSaving(true);
    setShippingSaved(false);
    try {
      await saveShippingConfig(shipping);
      setShippingSaved(true);
      window.setTimeout(() => setShippingSaved(false), 2600);
    } catch (err) {
      console.error('Failed to save shipping config:', err);
      setBanner({ type: 'error', text: m.errGeneric });
    } finally {
      setShippingSaving(false);
    }
  }

  async function handleToggle(item) {
    const nextActive = !item.active;
    setDiscounts((prev) => prev.map((d) => (d.id === item.id ? { ...d, active: nextActive } : d)));
    try {
      await toggleDiscountActive(item.id, nextActive);
    } catch (err) {
      console.error('Toggle failed:', err);
      setDiscounts((prev) => prev.map((d) => (d.id === item.id ? { ...d, active: item.active } : d)));
      setBanner({ type: 'error', text: m.errGeneric });
    }
  }

  async function handleDelete(item) {
    if (!window.confirm(m.confirmDelete)) return;
    setBusy(true);
    try {
      await deleteDiscount(item.id);
      setDiscounts((prev) => prev.filter((d) => d.id !== item.id));
      setBanner({ type: 'success', text: m.deleted });
    } catch (err) {
      console.error('Delete failed:', err);
      setBanner({ type: 'error', text: m.errGeneric });
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyCode(item) {
    try {
      await navigator.clipboard.writeText(item.code);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId((cur) => (cur === item.id ? null : cur)), 1600);
    } catch {
      // Clipboard might be unavailable in restricted contexts
    }
  }

  async function handleSaveModal(e) {
    e.preventDefault();
    setModalError('');

    if (!draft.title.trim()) {
      setModalError(m.errTitleRequired);
      return;
    }
    if (draft.kind === 'code' && !draft.code.trim()) {
      setModalError(m.errCodeRequired);
      return;
    }
    if (draft.type !== 'free_shipping') {
      const val = Number(draft.value);
      if (!Number.isFinite(val) || val <= 0) {
        setModalError(m.errValueRequired);
        return;
      }
      if (draft.type === 'percent' && val > 100) {
        setModalError(m.errPercentMax);
        return;
      }
    }

    setBusy(true);
    try {
      await saveDiscount({
        ...draft,
        startsAt: datetimeLocalToIso(draft.startsAt),
        endsAt: datetimeLocalToIso(draft.endsAt),
      });
      setModalOpen(false);
      setBanner({ type: 'success', text: m.saved });
      const fresh = await listDiscounts();
      setDiscounts(fresh);
    } catch (err) {
      console.error('Save discount failed:', err);
      setModalError(m.errGeneric);
    } finally {
      setBusy(false);
    }
  }

  function formatValueBadge(item) {
    if (item.type === 'free_shipping') return m.freeShippingBadge;
    if (item.type === 'percent') return `-${item.value}%`;
    return `-${item.value} kr`;
  }

  function formatScheduleSummary(item) {
    if (!item.schedule?.enabled) return m.alwaysActive;
    const days = WEEKDAY_ORDER.filter((d) => (item.schedule.days || []).includes(d))
      .map((d) => m.daysShort[d])
      .join(', ');
    return `${days || '—'} ${item.schedule.from}–${item.schedule.to}`;
  }

  function formatScope(item) {
    if (item.appliesTo === 'categories') {
      return item.categories.length ? item.categories.join(', ') : m.scopeCategories;
    }
    if (item.appliesTo === 'products') {
      return `${m.scopeProducts} (${item.productIds.length})`;
    }
    return m.scopeAll;
  }

  function renderStatusPill(item) {
    const { status, countdownMs } = item.live;
    if (status === 'live') {
      return (
        <span className="discount-status-pill live">
          <span className="status-dot-pulse" />
          {m.statusLive}
          {countdownMs != null && (
            <span className="discount-countdown">· {formatCountdown(countdownMs)}</span>
          )}
        </span>
      );
    }
    if (status === 'scheduled') {
      return <span className="discount-status-pill scheduled">🕒 {m.statusScheduled}</span>;
    }
    if (status === 'paused') {
      return <span className="discount-status-pill paused">⏸️ {m.statusPaused}</span>;
    }
    return <span className="discount-status-pill expired">⌛ {m.statusExpired}</span>;
  }

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        String(p.title || '').toLowerCase().includes(q) ||
        String(p.category || '').toLowerCase().includes(q),
    );
  }, [products, productSearch]);

  function toggleDay(day) {
    setDraft((prev) => {
      const current = prev.schedule.days || [];
      const next = current.includes(day) ? current.filter((d) => d !== day) : [...current, day];
      return { ...prev, schedule: { ...prev.schedule, days: next } };
    });
  }

  function toggleCategory(cat) {
    setDraft((prev) => {
      const has = prev.categories.includes(cat);
      return {
        ...prev,
        categories: has ? prev.categories.filter((c) => c !== cat) : [...prev.categories, cat],
      };
    });
  }

  function toggleProduct(id) {
    setDraft((prev) => {
      const has = prev.productIds.includes(id);
      return {
        ...prev,
        productIds: has ? prev.productIds.filter((p) => p !== id) : [...prev.productIds, id],
      };
    });
  }

  return (
    <div className="discounts-page">
      <div className="discounts-header">
        <div>
          <h1>{m.title}</h1>
          <p>{m.subtitle}</p>
        </div>
        <div className="discounts-header-actions">
          <button type="button" className="btn btn-ghost" onClick={loadAll} disabled={loading}>
            <Refresh width={16} height={16} />
            {m.refresh}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => openNewModal()}>
            <Plus width={17} height={17} />
            {m.newDiscount}
          </button>
        </div>
      </div>

      {banner.text && (
        <div className={`disc-alert ${banner.type}`} role="status">
          {banner.text}
        </div>
      )}

      {/* KPI Strip + Inline Shipping Config */}
      <div className="discounts-top-grid">
        <div className="discounts-kpi">
          <span>{m.kpiActiveCampaigns}</span>
          <strong>{kpis.activeAutomatic}</strong>
        </div>
        <div className="discounts-kpi is-coral">
          <span>{m.kpiActiveCodes}</span>
          <strong>{kpis.activeCodes}</strong>
        </div>
        <div className="discounts-kpi is-sage">
          <span>{m.kpiRedemptions}</span>
          <strong>{kpis.totalUsed}</strong>
        </div>

        <div className="shipping-inline-card">
          <div className="shipping-inline-head">
            <strong>🚚 {m.shippingTitle}</strong>
            {shippingSaved && <span className="shipping-saved-tag">{m.shippingSaved}</span>}
          </div>
          <form className="shipping-inline-form" onSubmit={handleSaveShipping}>
            <label className="shipping-inline-field">
              {m.shippingFeeLabel}
              <input
                type="number"
                min="0"
                step="1"
                value={shipping.shippingFee}
                onChange={(e) => setShipping((s) => ({ ...s, shippingFee: e.target.value }))}
              />
            </label>
            <label className="shipping-inline-field">
              {m.freeShippingLabel}
              <input
                type="number"
                min="0"
                step="1"
                value={shipping.freeShippingThreshold}
                onChange={(e) => setShipping((s) => ({ ...s, freeShippingThreshold: e.target.value }))}
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={shippingSaving}>
              <Save width={15} height={15} />
              {m.saveShipping}
            </button>
          </form>
        </div>
      </div>

      {/* Quick Templates */}
      <div className="quick-templates-bar">
        <span className="quick-templates-label">
          <Sparkle width={14} height={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
          {m.quickTemplatesTitle}
        </span>
        <div className="quick-templates-row">
          {templates.map((tpl) => (
            <button
              key={tpl.key}
              type="button"
              className={`quick-tpl-btn ${tpl.coral ? 'is-coral' : ''}`}
              onClick={() => openNewModal(tpl.draft)}
            >
              {tpl.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="discounts-tabs-bar">
        <div className="discounts-tabs" role="tablist">
          {[
            { id: 'all', label: m.tabAll, count: counts.all },
            { id: 'automatic', label: m.tabAutomatic, count: counts.automatic },
            { id: 'code', label: m.tabCode, count: counts.code },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`discounts-tab ${tab === item.id ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
              <span className="discounts-tab-count">{item.count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Cards Grid */}
      {loading ? (
        <p style={{ color: 'var(--ink-soft)' }}>{m.loading}</p>
      ) : visible.length === 0 ? (
        <div className="discounts-empty">
          <h3>{m.emptyTitle}</h3>
          <p>{m.emptySub}</p>
        </div>
      ) : (
        <div className="discounts-grid">
          {visible.map((item) => (
            <article
              key={item.id}
              className={`discount-card ${item.live.status === 'live' ? 'is-live' : ''} ${
                !item.active ? 'is-paused' : ''
              }`}
            >
              <div className="discount-card-top">
                {renderStatusPill(item)}
                <span className={`discount-value-badge ${item.kind === 'code' ? 'is-coral' : ''}`}>
                  {formatValueBadge(item)}
                </span>
              </div>

              <div className="discount-card-title-row">
                <h3>{item.title || (item.kind === 'code' ? item.code : m.kindAutomatic)}</h3>
                {item.kind === 'code' && item.code && (
                  <button
                    type="button"
                    className="discount-code-pill"
                    onClick={() => handleCopyCode(item)}
                    title={m.copyCode}
                  >
                    <span>{item.code}</span>
                    <small>{copiedId === item.id ? m.copied : m.copyCode}</small>
                  </button>
                )}
                {item.badge && <span className="discount-banner-badge">{item.badge}</span>}
              </div>

              <div className="discount-meta-list">
                <div className="discount-meta-row">
                  <span>{m.fieldDays}</span>
                  <strong>{formatScheduleSummary(item)}</strong>
                </div>
                <div className="discount-meta-row">
                  <span>{m.fieldAppliesTo}</span>
                  <strong>{formatScope(item)}</strong>
                </div>
                {item.minSubtotal > 0 && (
                  <div className="discount-meta-row">
                    <span>{m.minSubtotalShort}</span>
                    <strong>{item.minSubtotal} kr</strong>
                  </div>
                )}
                <div className="discount-meta-row">
                  <span>{m.usageLabel}</span>
                  <strong>
                    {item.usedCount} / {item.usageLimit ? item.usageLimit : '∞'}
                  </strong>
                </div>
                {item.combinable && (
                  <div className="discount-meta-row">
                    <span>{m.combinableYes}</span>
                    <strong>
                      <Check width={14} height={14} style={{ color: 'var(--disc-teal)', verticalAlign: '-2px' }} />
                    </strong>
                  </div>
                )}
              </div>

              <div className="discount-card-footer">
                <label className="disc-switch">
                  <input
                    type="checkbox"
                    checked={item.active}
                    onChange={() => handleToggle(item)}
                  />
                  <span className="disc-switch-track" />
                  <span>{item.active ? m.fieldActive : m.statusPaused}</span>
                </label>

                <div className="discount-card-actions">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ padding: '7px 11px' }}
                    onClick={() => openEditModal(item)}
                    title={m.edit}
                  >
                    <Edit width={15} height={15} />
                    {m.edit}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ padding: '7px 10px', color: 'var(--danger)' }}
                    onClick={() => handleDelete(item)}
                    disabled={busy}
                    title={m.delete}
                    aria-label={m.delete}
                  >
                    <Trash width={15} height={15} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="discount-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => !busy && setModalOpen(false)}
        >
          <form
            className="discount-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveModal}
          >
            <div className="discount-modal-head">
              <h2>{draft.id ? m.modalEditTitle : m.modalCreateTitle}</h2>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: 8 }}
                onClick={() => setModalOpen(false)}
                aria-label={m.cancel}
              >
                <X width={18} height={18} />
              </button>
            </div>

            <div className="discount-modal-body">
              {modalError && <div className="disc-alert error">{modalError}</div>}

              <div className="disc-form-grid">
                <label className="disc-field full">
                  {m.fieldTitle}
                  <input
                    type="text"
                    required
                    placeholder={m.fieldTitlePlaceholder}
                    value={draft.title}
                    onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                  />
                </label>

                <div className="disc-field full">
                  {m.fieldKind}
                  <div className="disc-segment">
                    <button
                      type="button"
                      className={draft.kind === 'automatic' ? 'active' : ''}
                      onClick={() => setDraft((d) => ({ ...d, kind: 'automatic' }))}
                    >
                      ⚡ {m.kindAutomatic}
                    </button>
                    <button
                      type="button"
                      className={draft.kind === 'code' ? 'active' : ''}
                      onClick={() => setDraft((d) => ({ ...d, kind: 'code' }))}
                    >
                      🎟️ {m.kindCode}
                    </button>
                  </div>
                </div>

                {draft.kind === 'code' && (
                  <label className="disc-field full">
                    {m.fieldCode}
                    <div className="disc-code-input-row">
                      <input
                        type="text"
                        required
                        placeholder={m.fieldCodePlaceholder}
                        value={draft.code}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            code: e.target.value.toUpperCase().replace(/\s+/g, ''),
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setDraft((d) => ({ ...d, code: generatePromoCode('VASK') }))}
                      >
                        {m.generateCode}
                      </button>
                    </div>
                  </label>
                )}

                <div className="disc-field full">
                  {m.fieldType}
                  <div className="disc-segment disc-segment-3">
                    <button
                      type="button"
                      className={draft.type === 'percent' ? 'active' : ''}
                      onClick={() => setDraft((d) => ({ ...d, type: 'percent' }))}
                    >
                      {m.typePercent}
                    </button>
                    <button
                      type="button"
                      className={draft.type === 'fixed' ? 'active' : ''}
                      onClick={() => setDraft((d) => ({ ...d, type: 'fixed' }))}
                    >
                      {m.typeFixed}
                    </button>
                    <button
                      type="button"
                      className={draft.type === 'free_shipping' ? 'active' : ''}
                      onClick={() => setDraft((d) => ({ ...d, type: 'free_shipping', value: 0 }))}
                    >
                      {m.typeFreeShipping}
                    </button>
                  </div>
                </div>

                {draft.type !== 'free_shipping' && (
                  <label className="disc-field">
                    {draft.type === 'percent' ? m.fieldValuePercent : m.fieldValueFixed}
                    <input
                      type="number"
                      min="1"
                      max={draft.type === 'percent' ? 100 : 100000}
                      step="1"
                      required
                      value={draft.value}
                      onChange={(e) => setDraft((d) => ({ ...d, value: e.target.value }))}
                    />
                  </label>
                )}

                <label className="disc-field">
                  {m.fieldBadge}
                  <input
                    type="text"
                    placeholder={m.fieldBadgePlaceholder}
                    value={draft.badge}
                    onChange={(e) => setDraft((d) => ({ ...d, badge: e.target.value }))}
                  />
                </label>

                <div className="disc-field full">
                  {m.fieldAppliesTo}
                  <div className="disc-segment disc-segment-3">
                    <button
                      type="button"
                      className={draft.appliesTo === 'all' ? 'active' : ''}
                      onClick={() => setDraft((d) => ({ ...d, appliesTo: 'all' }))}
                    >
                      {m.scopeAll}
                    </button>
                    <button
                      type="button"
                      className={draft.appliesTo === 'categories' ? 'active' : ''}
                      onClick={() => setDraft((d) => ({ ...d, appliesTo: 'categories' }))}
                    >
                      {m.scopeCategories}
                    </button>
                    <button
                      type="button"
                      className={draft.appliesTo === 'products' ? 'active' : ''}
                      onClick={() => setDraft((d) => ({ ...d, appliesTo: 'products' }))}
                    >
                      {m.scopeProducts}
                    </button>
                  </div>
                </div>

                {draft.appliesTo === 'categories' && (
                  <div className="disc-field full">
                    {m.fieldCategories}
                    <div className="disc-chips-wrap">
                      {SHOP_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          className={`disc-chip ${draft.categories.includes(cat) ? 'active' : ''}`}
                          onClick={() => toggleCategory(cat)}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {draft.appliesTo === 'products' && (
                  <div className="disc-field full">
                    {m.fieldProducts} ({draft.productIds.length})
                    <div className="disc-product-picker">
                      <input
                        type="text"
                        className="disc-product-picker-search"
                        placeholder={m.searchProducts}
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                      />
                      <div className="disc-product-picker-list">
                        {filteredProducts.map((p) => (
                          <label key={p.id} className="disc-product-option">
                            <input
                              type="checkbox"
                              checked={draft.productIds.includes(p.id)}
                              onChange={() => toggleProduct(p.id)}
                            />
                            <span>
                              <strong>{p.title}</strong> · {p.category} ({p.price} kr)
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <label className="disc-field">
                  {m.fieldMinSubtotal}
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={draft.minSubtotal}
                    onChange={(e) => setDraft((d) => ({ ...d, minSubtotal: e.target.value }))}
                  />
                </label>

                <label className="disc-field">
                  {m.fieldUsageLimit}
                  <input
                    type="number"
                    min="1"
                    step="1"
                    placeholder={m.unlimited}
                    value={draft.usageLimit}
                    onChange={(e) => setDraft((d) => ({ ...d, usageLimit: e.target.value }))}
                  />
                </label>

                <label className="disc-field">
                  {m.fieldStartsAt}
                  <input
                    type="datetime-local"
                    value={draft.startsAt}
                    onChange={(e) => setDraft((d) => ({ ...d, startsAt: e.target.value }))}
                  />
                </label>

                <label className="disc-field">
                  {m.fieldEndsAt}
                  <input
                    type="datetime-local"
                    value={draft.endsAt}
                    onChange={(e) => setDraft((d) => ({ ...d, endsAt: e.target.value }))}
                  />
                </label>

                {/* Happy Hour Weekly Schedule */}
                <div className="disc-field full">
                  <div className="disc-schedule-box">
                    <label className="disc-checkbox-row">
                      <input
                        type="checkbox"
                        checked={draft.schedule.enabled}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            schedule: { ...d.schedule, enabled: e.target.checked },
                          }))
                        }
                      />
                      <span>⏰ {m.fieldScheduleToggle}</span>
                    </label>

                    {draft.schedule.enabled && (
                      <>
                        <div>
                          <div style={{ fontSize: '0.8rem', marginBottom: 6, color: 'var(--ink-soft)' }}>
                            {m.fieldDays}
                          </div>
                          <div className="disc-day-pills">
                            {WEEKDAY_ORDER.map((day) => (
                              <button
                                key={day}
                                type="button"
                                className={`disc-day-pill ${
                                  (draft.schedule.days || []).includes(day) ? 'active' : ''
                                }`}
                                onClick={() => toggleDay(day)}
                              >
                                {m.daysShort[day]}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="disc-form-grid">
                          <label className="disc-field">
                            {m.fieldFrom}
                            <input
                              type="time"
                              value={draft.schedule.from}
                              onChange={(e) =>
                                setDraft((d) => ({
                                  ...d,
                                  schedule: { ...d.schedule, from: e.target.value },
                                }))
                              }
                            />
                          </label>
                          <label className="disc-field">
                            {m.fieldTo}
                            <input
                              type="time"
                              value={draft.schedule.to}
                              onChange={(e) =>
                                setDraft((d) => ({
                                  ...d,
                                  schedule: { ...d.schedule, to: e.target.value },
                                }))
                              }
                            />
                          </label>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div className="disc-field full">
                  <label className="disc-checkbox-row">
                    <input
                      type="checkbox"
                      checked={draft.combinable}
                      onChange={(e) => setDraft((d) => ({ ...d, combinable: e.target.checked }))}
                    />
                    <span>{m.fieldCombinable}</span>
                  </label>
                </div>

                <div className="disc-field full">
                  <label className="disc-checkbox-row">
                    <input
                      type="checkbox"
                      checked={draft.active}
                      onChange={(e) => setDraft((d) => ({ ...d, active: e.target.checked }))}
                    />
                    <span>{m.fieldActive}</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="discount-modal-foot">
              <button type="button" className="btn btn-ghost" onClick={() => setModalOpen(false)} disabled={busy}>
                {m.cancel}
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                <Save width={16} height={16} />
                {busy ? m.saving : m.save}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
