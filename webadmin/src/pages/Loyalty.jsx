import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../context/I18nContext.jsx';
import {
  computeMarginSimulation,
  DEFAULT_LOYALTY_CONFIG,
  getLoyaltyConfig,
  listTopLoyaltyMembers,
  matchStreakTier,
  REWARD_TYPES,
  saveLoyaltyConfig,
} from '../lib/loyaltyApi.js';
import { loyaltyMessages } from '../lib/loyaltyI18n.js';
import { Check, Flame, Plus, Refresh, Save, Sparkle, Trash } from '../components/Icons.jsx';
import '../styles/loyalty.css';

function roundClean(num) {
  return Math.round(Number(num || 0) * 100) / 100;
}

function createBlankTier(existingCount) {
  return {
    id: `tier_${Date.now()}_${existingCount}`,
    name: `Nivå ${existingCount + 1}`,
    minStreak: 30 * (existingCount + 1),
    rewardType: 'percent',
    value: 5,
    minOrder: 499,
    badge: `⭐ Nivå ${existingCount + 1}`,
    active: true,
  };
}

export default function Loyalty() {
  const { language } = useI18n();
  const m = loyaltyMessages[language] || loyaltyMessages.no;

  const [config, setConfig] = useState(DEFAULT_LOYALTY_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState(null); // { type: 'ok' | 'error', text: string }

  const [members, setMembers] = useState([]);
  const [membersLoading, setMembersLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    Promise.all([
      getLoyaltyConfig().catch(() => ({ exists: false, config: DEFAULT_LOYALTY_CONFIG })),
      listTopLoyaltyMembers(10).catch(() => []),
    ]).then(([cfgRes, topUsers]) => {
      if (!alive) return;
      setConfig(cfgRes.config);
      setMembers(topUsers);
      setLoading(false);
      setMembersLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  const simulation = useMemo(() => computeMarginSimulation(config), [config]);

  function showToast(type, text) {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((current) => (current?.text === text ? null : current));
    }, 4000);
  }

  function updateField(key, value) {
    setConfig((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  }

  function updateTier(index, patch) {
    setConfig((prev) => {
      const nextTiers = prev.tiers.map((tier, idx) =>
        idx === index ? { ...tier, ...patch } : tier,
      );
      return { ...prev, tiers: nextTiers };
    });
    setDirty(true);
  }

  function handleAddTier() {
    setConfig((prev) => ({
      ...prev,
      tiers: [...prev.tiers, createBlankTier(prev.tiers.length)],
    }));
    setDirty(true);
  }

  function handleDeleteTier(index) {
    setConfig((prev) => ({
      ...prev,
      tiers: prev.tiers.filter((_, idx) => idx !== index),
    }));
    setDirty(true);
  }

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    try {
      const saved = await saveLoyaltyConfig(config);
      setConfig(saved);
      setDirty(false);
      showToast('ok', m.savedToast);
    } catch (err) {
      console.error('Failed to save loyalty config:', err);
      showToast('error', m.saveErrorToast);
    } finally {
      setSaving(false);
    }
  }

  async function handleRefreshMembers() {
    setMembersLoading(true);
    try {
      const topUsers = await listTopLoyaltyMembers(10);
      setMembers(topUsers);
    } finally {
      setMembersLoading(false);
    }
  }

  const pointsPer10 = roundClean((config.pointsPerNok ?? 0.1) * 10);
  const krPer100 = roundClean((config.krPerPoint ?? 0.1) * 100);
  const simBarPct = Math.min(100, Math.round((simulation.estimatedCostPct / 20) * 100));

  const healthLabel =
    simulation.health === 'healthy'
      ? m.healthHealthy
      : simulation.health === 'moderate'
        ? m.healthModerate
        : m.healthHigh;

  if (loading) {
    return (
      <div className="loyalty-page">
        <div className="loyalty-card">
          <p className="loyalty-empty">{m.loading}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="loyalty-page">
      {/* Header */}
      <div className="loyalty-header">
        <div>
          <h1>
            <Flame width={24} height={24} style={{ color: '#e18178' }} />
            {m.pageTitle}
          </h1>
          <p>{m.pageSubtitle}</p>
        </div>
        <div className="loyalty-header-actions">
          {dirty && <span className="loyalty-unsaved-pill">{m.unsavedHint}</span>}
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSave}
            disabled={saving}
          >
            <Save width={17} height={17} />
            {saving ? m.savingBtn : m.saveBtn}
          </button>
        </div>
      </div>

      {toast && (
        <div className={`loyalty-toast ${toast.type === 'error' ? 'is-error' : ''}`} role="status">
          <Check width={16} height={16} />
          <span>{toast.text}</span>
        </div>
      )}

      {/* Master Switch Bar */}
      <div className={`loyalty-master-bar ${config.enabled ? 'is-enabled' : ''}`}>
        <div className="loyalty-master-info">
          <div className="loyalty-master-icon">
            <Sparkle width={21} height={21} />
          </div>
          <div>
            <div className="loyalty-master-title">{m.masterSwitchLabel}</div>
            <div className="loyalty-master-status">
              <span className="loyalty-status-dot" />
              {config.enabled ? m.masterSwitchOn : m.masterSwitchOff}
            </div>
          </div>
        </div>
        <label className="loy-switch" aria-label={m.masterSwitchLabel}>
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => updateField('enabled', e.target.checked)}
          />
          <span className="loy-switch-track" />
        </label>
      </div>

      {/* Live Margin Protection Simulator */}
      <section className={`loyalty-sim-card health-${simulation.health}`}>
        <div className="loyalty-sim-head">
          <div>
            <h2>{m.simTitle}</h2>
            <p>{m.simSubtitle}</p>
          </div>
          <span className={`loyalty-health-badge is-${simulation.health}`}>
            {healthLabel}
          </span>
        </div>

        <div className="loyalty-sim-grid">
          <div className="loyalty-sim-metric is-primary">
            <span className="loyalty-sim-label">{m.simEstimatedLabel}</span>
            <strong className="loyalty-sim-value is-rate">
              {simulation.estimatedCostPct.toLocaleString('nb-NO', {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              })}
              %
            </strong>
            <span className="loyalty-sim-sub">
              {m.simBreakdownPoints}: {simulation.basePointsPct}% • {m.simBreakdownTiers}:{' '}
              {simulation.tierWeightedPct}%
            </span>
          </div>

          <div className="loyalty-sim-metric">
            <span className="loyalty-sim-label">{m.simHardCapLabel}</span>
            <strong className="loyalty-sim-value">{simulation.maxDiscountPctOfCart}%</strong>
            <span className="loyalty-sim-sub">{m.maxDiscountPctLabel}</span>
          </div>

          <div className="loyalty-sim-metric">
            <span className="loyalty-sim-label">{m.simMinOrderLabel}</span>
            <strong className="loyalty-sim-value">
              {simulation.minOrderForRedeem.toLocaleString('nb-NO')} kr
            </strong>
            <span className="loyalty-sim-sub">{m.minRedeemLabel}: {config.minRedeemPoints}</span>
          </div>

          <div className="loyalty-sim-metric">
            <span className="loyalty-sim-label">{m.simStackingLabel}</span>
            <strong
              className="loyalty-sim-value"
              style={{
                fontSize: '1.15rem',
                marginTop: 6,
                color: simulation.stackWithPromotions ? '#c77d1d' : '#23767b',
              }}
            >
              {simulation.stackWithPromotions ? m.simStackingOn : m.simStackingOff}
            </strong>
            <span className="loyalty-sim-sub">
              {config.subscriberPointsMultiplier}× {m.subMultiplierLabel.toLowerCase()}
            </span>
          </div>
        </div>

        <div className="loyalty-sim-bar-wrap">
          <div
            className="loyalty-sim-bar-track"
            role="progressbar"
            aria-valuenow={simulation.estimatedCostPct}
            aria-valuemin={0}
            aria-valuemax={20}
          >
            <div className="loyalty-sim-bar-fill" style={{ width: `${simBarPct}%` }} />
          </div>
          <div className="loyalty-sim-scale">
            <span>0%</span>
            <span>6% (Sunn)</span>
            <span>12% (Moderat)</span>
            <span>20%+</span>
          </div>
        </div>
      </section>

      {/* Points Rules Card */}
      <section className="loyalty-card">
        <div className="loyalty-card-head">
          <div>
            <h2>{m.pointsTitle}</h2>
            <p>{m.pointsSubtitle}</p>
          </div>
        </div>

        <div className="loyalty-rules-grid">
          <div className="loy-field">
            <label htmlFor="loy-points-per-10">{m.pointsPer10Label}</label>
            <div className="loy-input-wrap has-suffix">
              <input
                id="loy-points-per-10"
                type="number"
                min="0"
                step="0.5"
                value={pointsPer10}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  updateField('pointsPerNok', val / 10);
                }}
              />
              <span className="loy-input-suffix">p / 10 kr</span>
            </div>
            <span className="loy-field-hint">{m.pointsPer10Hint}</span>
          </div>

          <div className="loy-field">
            <label htmlFor="loy-kr-per-100">{m.krPer100Label}</label>
            <div className="loy-input-wrap has-suffix">
              <input
                id="loy-kr-per-100"
                type="number"
                min="0"
                step="1"
                value={krPer100}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  updateField('krPerPoint', val / 100);
                }}
              />
              <span className="loy-input-suffix">kr</span>
            </div>
            <span className="loy-field-hint">{m.krPer100Hint}</span>
          </div>

          <div className="loy-field">
            <label htmlFor="loy-min-redeem">{m.minRedeemLabel}</label>
            <div className="loy-input-wrap has-suffix">
              <input
                id="loy-min-redeem"
                type="number"
                min="0"
                step="10"
                value={config.minRedeemPoints}
                onChange={(e) =>
                  updateField('minRedeemPoints', Math.max(0, Math.round(Number(e.target.value) || 0)))
                }
              />
              <span className="loy-input-suffix">poeng</span>
            </div>
            <span className="loy-field-hint">{m.minRedeemHint}</span>
          </div>

          <div className="loy-field">
            <label htmlFor="loy-min-order">{m.minOrderLabel}</label>
            <div className="loy-input-wrap has-suffix">
              <input
                id="loy-min-order"
                type="number"
                min="0"
                step="50"
                value={config.minOrderForRedeem}
                onChange={(e) =>
                  updateField(
                    'minOrderForRedeem',
                    Math.max(0, Math.round(Number(e.target.value) || 0)),
                  )
                }
              />
              <span className="loy-input-suffix">kr</span>
            </div>
            <span className="loy-field-hint">{m.minOrderHint}</span>
          </div>

          <div className="loy-field">
            <label htmlFor="loy-max-pct">{m.maxDiscountPctLabel}</label>
            <div className="loy-input-wrap has-suffix">
              <input
                id="loy-max-pct"
                type="number"
                min="1"
                max="100"
                step="1"
                value={config.maxDiscountPctOfCart}
                onChange={(e) =>
                  updateField(
                    'maxDiscountPctOfCart',
                    Math.min(100, Math.max(1, Number(e.target.value) || 1)),
                  )
                }
              />
              <span className="loy-input-suffix">%</span>
            </div>
            <span className="loy-field-hint">{m.maxDiscountPctHint}</span>
          </div>

          <div className="loy-field">
            <label htmlFor="loy-sub-mult">{m.subMultiplierLabel}</label>
            <div className="loy-input-wrap has-suffix">
              <input
                id="loy-sub-mult"
                type="number"
                min="1"
                max="10"
                step="0.5"
                value={config.subscriberPointsMultiplier}
                onChange={(e) =>
                  updateField(
                    'subscriberPointsMultiplier',
                    Math.min(10, Math.max(1, Number(e.target.value) || 1)),
                  )
                }
              />
              <span className="loy-input-suffix">×</span>
            </div>
            <span className="loy-field-hint">{m.subMultiplierHint}</span>
          </div>
        </div>

        <div className="loyalty-toggles-grid">
          <div className="loyalty-toggle-row">
            <div className="loyalty-toggle-text">
              <strong>{m.stackToggleLabel}</strong>
              <span>{m.stackToggleHint}</span>
            </div>
            <label className="loy-switch is-sm" aria-label={m.stackToggleLabel}>
              <input
                type="checkbox"
                checked={config.stackWithPromotions}
                onChange={(e) => updateField('stackWithPromotions', e.target.checked)}
              />
              <span className="loy-switch-track" />
            </label>
          </div>

          <div className="loyalty-toggle-row">
            <div className="loyalty-toggle-text">
              <strong>{m.subOnlyToggleLabel}</strong>
              <span>{m.subOnlyToggleHint}</span>
            </div>
            <label className="loy-switch is-sm" aria-label={m.subOnlyToggleLabel}>
              <input
                type="checkbox"
                checked={config.requireActiveSubscription}
                onChange={(e) => updateField('requireActiveSubscription', e.target.checked)}
              />
              <span className="loy-switch-track" />
            </label>
          </div>
        </div>
      </section>

      {/* Streak Tiers Card */}
      <section className="loyalty-card">
        <div className="loyalty-card-head">
          <div>
            <h2>{m.tiersTitle}</h2>
            <p>{m.tiersSubtitle}</p>
          </div>
          <button type="button" className="btn btn-ghost" onClick={handleAddTier}>
            <Plus width={16} height={16} />
            {m.addTierBtn.replace(/^\+\s*/, '')}
          </button>
        </div>

        {config.tiers.length === 0 ? (
          <p className="loyalty-empty">{m.tierEmpty}</p>
        ) : (
          <div className="loyalty-tiers-grid">
            {config.tiers.map((tier, idx) => (
              <div
                key={tier.id || idx}
                className={`loyalty-tier-card ${tier.active ? 'is-active' : 'is-inactive'}`}
              >
                <div className="loyalty-tier-top">
                  <span className="loyalty-tier-pill">
                    {tier.badge || tier.name} • {tier.minStreak} {m.daysUnit}
                  </span>
                  <div className="loyalty-tier-controls">
                    <label className="loy-switch is-sm" title={m.tierActive}>
                      <input
                        type="checkbox"
                        checked={tier.active !== false}
                        onChange={(e) => updateTier(idx, { active: e.target.checked })}
                      />
                      <span className="loy-switch-track" />
                    </label>
                    <button
                      type="button"
                      className="loyalty-tier-delete"
                      onClick={() => handleDeleteTier(idx)}
                      title={m.tierDelete}
                      aria-label={m.tierDelete}
                    >
                      <Trash width={16} height={16} />
                    </button>
                  </div>
                </div>

                <div className="loyalty-tier-fields">
                  <div className="loy-field">
                    <label>{m.tierName}</label>
                    <input
                      type="text"
                      value={tier.name}
                      onChange={(e) => updateTier(idx, { name: e.target.value })}
                    />
                  </div>

                  <div className="loy-field">
                    <label>{m.tierMinStreak}</label>
                    <div className="loy-input-wrap has-suffix">
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={tier.minStreak}
                        onChange={(e) =>
                          updateTier(idx, {
                            minStreak: Math.max(1, Math.round(Number(e.target.value) || 1)),
                          })
                        }
                      />
                      <span className="loy-input-suffix">{m.daysUnit}</span>
                    </div>
                  </div>

                  <div className="loy-field">
                    <label>{m.tierRewardType}</label>
                    <select
                      value={tier.rewardType}
                      onChange={(e) => updateTier(idx, { rewardType: e.target.value })}
                    >
                      {REWARD_TYPES.map((rt) => (
                        <option key={rt} value={rt}>
                          {m.rewardTypes[rt]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="loy-field">
                    <label>
                      {tier.rewardType === 'percent' ? m.tierValuePercent : m.tierValue}
                    </label>
                    <div className="loy-input-wrap has-suffix">
                      <input
                        type="number"
                        min="0"
                        max={tier.rewardType === 'percent' ? 80 : 10000}
                        step="1"
                        value={tier.value}
                        disabled={
                          tier.rewardType === 'free_shipping' ||
                          tier.rewardType === 'early_happy_hour'
                        }
                        onChange={(e) =>
                          updateTier(idx, { value: Math.max(0, Number(e.target.value) || 0) })
                        }
                      />
                      <span className="loy-input-suffix">
                        {tier.rewardType === 'percent' ? '%' : 'kr'}
                      </span>
                    </div>
                  </div>

                  <div className="loy-field">
                    <label>{m.tierMinOrder}</label>
                    <div className="loy-input-wrap has-suffix">
                      <input
                        type="number"
                        min="0"
                        step="50"
                        value={tier.minOrder}
                        onChange={(e) =>
                          updateTier(idx, {
                            minOrder: Math.max(0, Math.round(Number(e.target.value) || 0)),
                          })
                        }
                      />
                      <span className="loy-input-suffix">kr</span>
                    </div>
                  </div>

                  <div className="loy-field">
                    <label>{m.tierBadge}</label>
                    <input
                      type="text"
                      value={tier.badge}
                      onChange={(e) => updateTier(idx, { badge: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Top Members Table */}
      <section className="loyalty-card">
        <div className="loyalty-card-head">
          <div>
            <h2>{m.membersTitle}</h2>
            <p>{m.membersSubtitle}</p>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={handleRefreshMembers}
            disabled={membersLoading}
          >
            <Refresh width={15} height={15} />
            {m.refreshBtn}
          </button>
        </div>

        {membersLoading ? (
          <p className="loyalty-empty">{m.loading}</p>
        ) : members.length === 0 ? (
          <p className="loyalty-empty">{m.membersEmpty}</p>
        ) : (
          <div className="loyalty-table-wrap">
            <table className="loyalty-table">
              <thead>
                <tr>
                  <th>{m.colMember}</th>
                  <th>{m.colPoints}</th>
                  <th>{m.colStreak}</th>
                  <th>{m.colTier}</th>
                </tr>
              </thead>
              <tbody>
                {members.map((user) => {
                  const matched = matchStreakTier(user.streakCount, config.tiers);
                  return (
                    <tr key={user.id}>
                      <td>
                        <div className="loyalty-member-cell">
                          <strong>{user.name}</strong>
                          {user.email && <span>{user.email}</span>}
                        </div>
                      </td>
                      <td>
                        <span className="loyalty-points-badge">
                          ✨ {user.points.toLocaleString('nb-NO')} {m.pointsUnit}
                        </span>
                      </td>
                      <td>
                        <span className="loyalty-streak-badge">
                          🔥 {user.streakCount} {m.daysUnit}
                        </span>
                      </td>
                      <td>
                        {matched ? (
                          <span className="loyalty-tier-tag">
                            {matched.badge || matched.name}
                          </span>
                        ) : (
                          <span className="loyalty-tier-tag is-none">{m.noTier}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
