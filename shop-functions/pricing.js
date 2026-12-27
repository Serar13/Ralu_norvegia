'use strict';

const OSLO_TZ = 'Europe/Oslo';
const WEEKDAY_MAP = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

const osloFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: OSLO_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value.toDate === 'function') {
    const d = value.toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'object' && (typeof value._seconds === 'number' || typeof value.seconds === 'number')) {
    const secs = typeof value._seconds === 'number' ? value._seconds : value.seconds;
    const nanos = typeof value._nanoseconds === 'number' ? value._nanoseconds : (value.nanoseconds || 0);
    return new Date(secs * 1000 + Math.floor(nanos / 1e6));
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function toOsloParts(date) {
  const parts = osloFormatter.formatToParts(date);
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = Number(map.hour) % 24;
  const minute = Number(map.minute);
  const second = Number(map.second);
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    weekday: WEEKDAY_MAP[map.weekday],
    hour,
    minute,
    second,
    minutesOfDay: hour * 60 + minute,
  };
}

function addDaysYMD(year, month, day, deltaDays) {
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    weekday: d.getUTCDay(),
  };
}

function osloWallTimeToUtc(year, month, day, hour, minute) {
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let candidate = targetAsUtc;
  for (let i = 0; i < 3; i += 1) {
    const parts = toOsloParts(new Date(candidate));
    const osloAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, 0, 0);
    const offset = osloAsUtc - candidate;
    const next = targetAsUtc - offset;
    if (next === candidate) break;
    candidate = next;
  }
  return new Date(candidate);
}

function parseTimeHHMM(str) {
  if (typeof str !== 'string') return null;
  const m = str.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h === 24 && min === 0) return 1440;
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function evaluateSchedule(schedule, nowInput, bounds = {}) {
  const now = toDate(nowInput) || new Date();
  const startBound = toDate(bounds.startsAt);
  const endBound = toDate(bounds.endsAt);

  if (!schedule || !schedule.enabled) {
    const inBounds = (!startBound || now >= startBound) && (!endBound || now <= endBound);
    return {
      active: inBounds,
      activeNow: inBounds,
      currentEndsAt: inBounds && endBound ? endBound.toISOString() : null,
      nextStartsAt: !inBounds && startBound && startBound > now && (!endBound || startBound <= endBound)
        ? startBound.toISOString()
        : null,
    };
  }

  const days = Array.isArray(schedule.days)
    ? [...new Set(schedule.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
    : [];
  const fromMin = parseTimeHHMM(schedule.from);
  const toMin = parseTimeHHMM(schedule.to);

  if (!days.length || fromMin === null || toMin === null || fromMin === toMin) {
    return { active: false, activeNow: false, currentEndsAt: null, nextStartsAt: null };
  }

  const overnight = fromMin > toMin;

  function windowAt(date) {
    const p = toOsloParts(date);
    if (!overnight) {
      if (days.includes(p.weekday) && p.minutesOfDay >= fromMin && p.minutesOfDay < toMin) {
        const endYmd = toMin === 1440 ? addDaysYMD(p.year, p.month, p.day, 1) : p;
        const endH = toMin === 1440 ? 0 : Math.floor(toMin / 60);
        const endM = toMin === 1440 ? 0 : toMin % 60;
        return {
          inWindow: true,
          endsAt: osloWallTimeToUtc(endYmd.year, endYmd.month, endYmd.day, endH, endM),
        };
      }
      return { inWindow: false, endsAt: null };
    }
    // Overnight: e.g. 22:00 - 02:00
    if (days.includes(p.weekday) && p.minutesOfDay >= fromMin) {
      const tomorrow = addDaysYMD(p.year, p.month, p.day, 1);
      return {
        inWindow: true,
        endsAt: osloWallTimeToUtc(tomorrow.year, tomorrow.month, tomorrow.day, Math.floor(toMin / 60), toMin % 60),
      };
    }
    const yesterdayWd = (p.weekday + 6) % 7;
    if (days.includes(yesterdayWd) && p.minutesOfDay < toMin) {
      return {
        inWindow: true,
        endsAt: osloWallTimeToUtc(p.year, p.month, p.day, Math.floor(toMin / 60), toMin % 60),
      };
    }
    return { inWindow: false, endsAt: null };
  }

  const nowWin = windowAt(now);
  const inBounds = (!startBound || now >= startBound) && (!endBound || now <= endBound);
  const activeNow = nowWin.inWindow && inBounds;

  let currentEndsAt = null;
  if (activeNow && nowWin.endsAt) {
    const effectiveEnd = endBound && endBound < nowWin.endsAt ? endBound : nowWin.endsAt;
    currentEndsAt = effectiveEnd.toISOString();
  }

  let nextStartsAt = null;
  if (!endBound || now < endBound) {
    const searchBase = startBound && startBound > now ? startBound : now;
    if (startBound && startBound > now && windowAt(startBound).inWindow) {
      if (!endBound || startBound <= endBound) {
        nextStartsAt = startBound.toISOString();
      }
    }
    if (!nextStartsAt) {
      const baseParts = toOsloParts(searchBase);
      const fromH = Math.floor(fromMin / 60);
      const fromM = fromMin % 60;
      for (let delta = 0; delta <= 8; delta += 1) {
        const ymd = addDaysYMD(baseParts.year, baseParts.month, baseParts.day, delta);
        if (!days.includes(ymd.weekday)) continue;
        const candidate = osloWallTimeToUtc(ymd.year, ymd.month, ymd.day, fromH, fromM);
        if (candidate <= now) continue;
        if (startBound && candidate < startBound) continue;
        if (endBound && candidate > endBound) break;
        nextStartsAt = candidate.toISOString();
        break;
      }
    }
  }

  return {
    active: activeNow,
    activeNow,
    currentEndsAt,
    nextStartsAt,
  };
}

const DEFAULT_LOYALTY_CONFIG = {
  enabled: false,
  pointsPerNok: 0.1,
  krPerPoint: 0.1,
  minRedeemPoints: 250,
  minOrderForRedeem: 599,
  maxDiscountPctOfCart: 15,
  stackWithPromotions: false,
  requireActiveSubscription: false,
  subscriberPointsMultiplier: 2,
  tiers: [
    { id: 'bronse', name: 'Bronse', minStreak: 30, rewardType: 'early_happy_hour', value: 2, minOrder: 0, badge: '🥉 Bronse (30d)', active: true },
    { id: 'solv', name: 'Sølv', minStreak: 60, rewardType: 'free_shipping', value: 0, minOrder: 499, badge: '🥈 Sølv (60d)', active: true },
    { id: 'gull', name: 'Gull VIP', minStreak: 100, rewardType: 'percent', value: 10, minOrder: 499, badge: '🥇 Gull VIP (100d)', active: true },
    { id: 'diamant', name: 'Diamant', minStreak: 200, rewardType: 'free_gift', value: 0, minOrder: 799, badge: '💎 Diamant (200d)', active: true },
  ],
};

function numOr(value, fallback, { min = -Infinity, max = Infinity } = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizeLoyaltyConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const tiers = Array.isArray(src.tiers)
    ? src.tiers
        .filter((t) => t && typeof t === 'object')
        .map((t) => ({
          id: String(t.id || '').trim(),
          name: String(t.name || '').trim(),
          minStreak: Math.floor(numOr(t.minStreak, 0, { min: 0 })),
          rewardType: String(t.rewardType || 'none').trim(),
          value: numOr(t.value, 0, { min: 0 }),
          minOrder: numOr(t.minOrder, 0, { min: 0 }),
          badge: String(t.badge || '').trim(),
          active: t.active !== false,
        }))
    : DEFAULT_LOYALTY_CONFIG.tiers.map((t) => ({ ...t }));

  return {
    enabled: src.enabled !== undefined ? Boolean(src.enabled) : DEFAULT_LOYALTY_CONFIG.enabled,
    pointsPerNok: numOr(src.pointsPerNok, DEFAULT_LOYALTY_CONFIG.pointsPerNok, { min: 0 }),
    krPerPoint: numOr(src.krPerPoint, DEFAULT_LOYALTY_CONFIG.krPerPoint, { min: 0.0001 }),
    minRedeemPoints: Math.floor(numOr(src.minRedeemPoints, DEFAULT_LOYALTY_CONFIG.minRedeemPoints, { min: 0 })),
    minOrderForRedeem: numOr(src.minOrderForRedeem, DEFAULT_LOYALTY_CONFIG.minOrderForRedeem, { min: 0 }),
    maxDiscountPctOfCart: numOr(src.maxDiscountPctOfCart, DEFAULT_LOYALTY_CONFIG.maxDiscountPctOfCart, { min: 0, max: 50 }),
    stackWithPromotions:
      src.stackWithPromotions !== undefined
        ? Boolean(src.stackWithPromotions)
        : DEFAULT_LOYALTY_CONFIG.stackWithPromotions,
    requireActiveSubscription:
      src.requireActiveSubscription !== undefined
        ? Boolean(src.requireActiveSubscription)
        : DEFAULT_LOYALTY_CONFIG.requireActiveSubscription,
    subscriberPointsMultiplier: numOr(
      src.subscriberPointsMultiplier,
      DEFAULT_LOYALTY_CONFIG.subscriberPointsMultiplier,
      { min: 1 }
    ),
    tiers,
  };
}

function distributeOreProportionally(targetOre, remainingOreByIndex, eligibleFilter = null) {
  const allocation = new Array(remainingOreByIndex.length).fill(0);
  const eligibleIndices = [];
  let eligibleRemainingOre = 0;

  for (let i = 0; i < remainingOreByIndex.length; i += 1) {
    if (remainingOreByIndex[i] > 0 && (!eligibleFilter || eligibleFilter(i))) {
      eligibleIndices.push(i);
      eligibleRemainingOre += remainingOreByIndex[i];
    }
  }

  const cappedTarget = Math.min(eligibleRemainingOre, Math.max(0, Math.round(targetOre)));
  if (cappedTarget === 0 || eligibleIndices.length === 0) return allocation;

  const shares = eligibleIndices.map((idx) => {
    const exact = (cappedTarget * remainingOreByIndex[idx]) / eligibleRemainingOre;
    const floored = Math.min(remainingOreByIndex[idx], Math.floor(exact));
    return { idx, floored, remainder: exact - floored };
  });
  const allocated = shares.reduce((sum, s) => sum + s.floored, 0);
  let leftover = cappedTarget - allocated;
  shares.sort((a, b) => b.remainder - a.remainder || a.idx - b.idx);
  for (const s of shares) {
    if (leftover <= 0) break;
    if (s.floored < remainingOreByIndex[s.idx]) {
      s.floored += 1;
      leftover -= 1;
    }
  }
  for (const s of shares) {
    allocation[s.idx] = s.floored;
  }
  return allocation;
}

function evaluateLoyalty({
  loyaltyConfig,
  userProfile = null,
  subtotalOre = 0,
  existingDiscountOre = 0,
  shippingOre = 0,
  usePoints = 0,
} = {}) {
  const cfg = normalizeLoyaltyConfig(loyaltyConfig);
  const pointsBalance = userProfile ? Math.max(0, Math.floor(Number(userProfile.points || 0))) : 0;
  const streakCount = userProfile ? Math.max(0, Math.floor(Number(userProfile.streakCount || 0))) : 0;
  const isSubscribed = userProfile
    ? Boolean(userProfile.isSubscribed || userProfile.subscriptionStatus === 'active')
    : false;

  const tier = userProfile
    ? cfg.tiers
        .filter((t) => t.active !== false && streakCount >= t.minStreak)
        .sort((a, b) => b.minStreak - a.minStreak)[0] || null
    : null;

  if (!cfg.enabled || !userProfile) {
    return {
      enabled: cfg.enabled,
      pointsBalance,
      streakCount,
      tier,
      tierSavings: 0,
      pointsRequested: 0,
      pointsApplied: 0,
      pointsSavings: 0,
      freeShippingFromTier: false,
      freeGiftFromTier: false,
      pointsEarned: 0,
      blockedReason: null,
    };
  }

  const pointsRequested = Math.max(0, Math.floor(Number(usePoints || 0)));
  const computeEarned = (finalProductOre) => {
    const paidNok = fromOre(Math.max(0, finalProductOre));
    const mult = isSubscribed ? cfg.subscriberPointsMultiplier : 1;
    return Math.max(0, Math.floor(paidNok * cfg.pointsPerNok * mult));
  };

  if (cfg.requireActiveSubscription && !isSubscribed) {
    return {
      enabled: true,
      pointsBalance,
      streakCount,
      tier,
      tierSavings: 0,
      pointsRequested,
      pointsApplied: 0,
      pointsSavings: 0,
      freeShippingFromTier: false,
      freeGiftFromTier: false,
      pointsEarned: 0,
      blockedReason: 'subscription_required',
    };
  }

  if (!cfg.stackWithPromotions && existingDiscountOre > 0) {
    const finalProductOre = Math.max(0, subtotalOre - existingDiscountOre);
    return {
      enabled: true,
      pointsBalance,
      streakCount,
      tier,
      tierSavings: 0,
      pointsRequested,
      pointsApplied: 0,
      pointsSavings: 0,
      freeShippingFromTier: false,
      freeGiftFromTier: false,
      pointsEarned: computeEarned(finalProductOre),
      blockedReason: 'cannot_stack',
    };
  }

  const maxLoyaltyOre = Math.floor((subtotalOre * Math.min(50, Math.max(0, cfg.maxDiscountPctOfCart))) / 100);
  const remainingAfterPromoOre = Math.max(0, subtotalOre - existingDiscountOre);

  let tierSavingsOre = 0;
  let freeShippingFromTier = false;
  let freeGiftFromTier = false;

  if (tier && subtotalOre >= toOre(tier.minOrder || 0)) {
    if (tier.rewardType === 'percent') {
      const pct = Math.max(0, Math.min(100, Number(tier.value || 0)));
      tierSavingsOre = Math.min(maxLoyaltyOre, remainingAfterPromoOre, Math.round((subtotalOre * pct) / 100));
    } else if (tier.rewardType === 'free_shipping') {
      freeShippingFromTier = shippingOre >= 0;
    } else if (tier.rewardType === 'free_gift') {
      freeGiftFromTier = true;
    }
  }

  let blockedReason = null;
  let pointsApplied = 0;
  let pointsSavingsOre = 0;

  if (pointsRequested > 0) {
    if (subtotalOre < toOre(cfg.minOrderForRedeem)) {
      blockedReason = 'min_order';
    } else if (pointsBalance < cfg.minRedeemPoints) {
      blockedReason = 'min_points';
    } else {
      const requested = Math.min(pointsRequested, pointsBalance);
      const orePerPoint = toOre(cfg.krPerPoint);
      if (requested > 0 && orePerPoint > 0) {
        const requestedSavingsOre = requested * orePerPoint;
        const remainingCapOre = Math.max(0, maxLoyaltyOre - tierSavingsOre);
        const remainingCartOre = Math.max(0, subtotalOre - existingDiscountOre - tierSavingsOre);
        pointsSavingsOre = Math.min(requestedSavingsOre, remainingCapOre, remainingCartOre);
        if (pointsSavingsOre > 0) {
          pointsApplied = Math.min(requested, Math.ceil(pointsSavingsOre / orePerPoint));
        }
      }
    }
  }

  const finalProductOre = Math.max(0, subtotalOre - existingDiscountOre - tierSavingsOre - pointsSavingsOre);
  const pointsEarned = computeEarned(finalProductOre);

  return {
    enabled: true,
    pointsBalance,
    streakCount,
    tier,
    tierSavings: fromOre(tierSavingsOre),
    pointsRequested,
    pointsApplied,
    pointsSavings: fromOre(pointsSavingsOre),
    freeShippingFromTier,
    freeGiftFromTier,
    pointsEarned,
    blockedReason,
  };
}

function toOre(nok) {
  return Math.round(Number(nok || 0) * 100);
}

function fromOre(ore) {
  return Math.round(ore) / 100;
}

function isLineEligible(line, discount) {
  const appliesTo = discount.appliesTo || 'all';
  if (appliesTo === 'all') return true;
  if (appliesTo === 'products') {
    const ids = Array.isArray(discount.productIds) ? discount.productIds : [];
    return ids.includes(line.id);
  }
  if (appliesTo === 'categories') {
    const cats = Array.isArray(discount.categories)
      ? discount.categories.map((c) => String(c || '').trim().toLowerCase())
      : [];
    return cats.includes(String(line.category || '').trim().toLowerCase());
  }
  return false;
}

function validateDiscount(discount, { now, lines, subtotalOre }) {
  if (!discount || discount.active === false) {
    return { valid: false, reason: 'inactive' };
  }
  const startBound = toDate(discount.startsAt);
  if (startBound && now < startBound) {
    return { valid: false, reason: 'not_started' };
  }
  const endBound = toDate(discount.endsAt);
  if (endBound && now > endBound) {
    return { valid: false, reason: 'expired' };
  }
  if (discount.schedule && discount.schedule.enabled) {
    const sched = evaluateSchedule(discount.schedule, now);
    if (!sched.activeNow) {
      return { valid: false, reason: 'outside_schedule' };
    }
  }
  const usageLimit = Number(discount.usageLimit || 0);
  const usedCount = Number(discount.usedCount || 0);
  if (usageLimit > 0 && usedCount >= usageLimit) {
    return { valid: false, reason: 'usage_limit' };
  }
  const minSubtotalOre = toOre(discount.minSubtotal || 0);
  if (minSubtotalOre > 0 && subtotalOre < minSubtotalOre) {
    return { valid: false, reason: 'min_subtotal' };
  }
  if (discount.type !== 'free_shipping') {
    const hasEligible = lines.some((line) => isLineEligible(line, discount));
    if (!hasEligible) {
      return { valid: false, reason: 'not_applicable' };
    }
  }
  return { valid: true, reason: null };
}

function computeDiscountEffect(discount, lines, remainingOreByIndex, currentShippingOre) {
  const lineDiscountsOre = new Array(lines.length).fill(0);

  if (discount.type === 'free_shipping') {
    return {
      productDiscountOre: 0,
      shippingSavedOre: currentShippingOre,
      totalSavingsOre: currentShippingOre,
      freeShipping: true,
      lineDiscountsOre,
    };
  }

  const eligibleIndices = [];
  let eligibleRemainingOre = 0;
  for (let i = 0; i < lines.length; i += 1) {
    if (remainingOreByIndex[i] > 0 && isLineEligible(lines[i], discount)) {
      eligibleIndices.push(i);
      eligibleRemainingOre += remainingOreByIndex[i];
    }
  }

  if (eligibleIndices.length === 0 || eligibleRemainingOre <= 0) {
    return {
      productDiscountOre: 0,
      shippingSavedOre: 0,
      totalSavingsOre: 0,
      freeShipping: false,
      lineDiscountsOre,
    };
  }

  if (discount.type === 'percent') {
    const pct = Math.max(0, Math.min(100, Number(discount.value || 0)));
    let totalDisc = 0;
    for (const idx of eligibleIndices) {
      const rem = remainingOreByIndex[idx];
      const disc = Math.min(rem, Math.round((rem * pct) / 100));
      lineDiscountsOre[idx] = disc;
      totalDisc += disc;
    }
    return {
      productDiscountOre: totalDisc,
      shippingSavedOre: 0,
      totalSavingsOre: totalDisc,
      freeShipping: false,
      lineDiscountsOre,
    };
  }

  if (discount.type === 'fixed') {
    const targetOre = Math.min(eligibleRemainingOre, Math.max(0, toOre(discount.value || 0)));
    if (targetOre === 0) {
      return {
        productDiscountOre: 0,
        shippingSavedOre: 0,
        totalSavingsOre: 0,
        freeShipping: false,
        lineDiscountsOre,
      };
    }
    // Proportional distribution with largest-remainder rounding so sum === targetOre exactly
    const shares = eligibleIndices.map((idx) => {
      const exact = (targetOre * remainingOreByIndex[idx]) / eligibleRemainingOre;
      const floored = Math.min(remainingOreByIndex[idx], Math.floor(exact));
      return { idx, floored, remainder: exact - floored };
    });
    let allocated = shares.reduce((sum, s) => sum + s.floored, 0);
    let leftover = targetOre - allocated;
    shares.sort((a, b) => b.remainder - a.remainder || a.idx - b.idx);
    for (const s of shares) {
      if (leftover <= 0) break;
      if (s.floored < remainingOreByIndex[s.idx]) {
        s.floored += 1;
        leftover -= 1;
      }
    }
    let totalDisc = 0;
    for (const s of shares) {
      lineDiscountsOre[s.idx] = s.floored;
      totalDisc += s.floored;
    }
    return {
      productDiscountOre: totalDisc,
      shippingSavedOre: 0,
      totalSavingsOre: totalDisc,
      freeShipping: false,
      lineDiscountsOre,
    };
  }

  return {
    productDiscountOre: 0,
    shippingSavedOre: 0,
    totalSavingsOre: 0,
    freeShipping: false,
    lineDiscountsOre,
  };
}

function formatAppliedDiscount(discount, effect) {
  const amountOre = discount.type === 'free_shipping' ? effect.shippingSavedOre : effect.productDiscountOre;
  return {
    id: discount.id,
    title: discount.title || '',
    kind: discount.kind || 'code',
    code: discount.kind === 'code' ? (discount.code || null) : null,
    type: discount.type,
    amount: fromOre(amountOre),
  };
}

function calculateQuote({
  items,
  productsById,
  discounts = [],
  siteConfig = {},
  code = '',
  now: nowInput,
  loyaltyConfig = null,
  userProfile = null,
  usePoints = 0,
}) {
  const now = toDate(nowInput) || new Date();

  // Merge duplicate product IDs while preserving order
  const merged = new Map();
  for (const item of items) {
    const id = String(item.id || '').trim();
    const qty = Number(item.qty);
    if (!merged.has(id)) {
      merged.set(id, qty);
    } else {
      merged.set(id, merged.get(id) + qty);
    }
  }

  const baseLines = [];
  let subtotalOre = 0;

  for (const [id, qty] of merged.entries()) {
    const product = productsById.get(id);
    if (!product || product.active === false) {
      const err = new Error('product_unavailable');
      err.code = 'product_unavailable';
      err.productId = id;
      throw err;
    }
    const unitPriceOre = toOre(product.price);
    const grossOre = unitPriceOre * qty;
    subtotalOre += grossOre;
    baseLines.push({
      id,
      title: product.title || 'Produkt',
      image: product.image || '',
      category: product.category || '',
      sku: product.sku || '',
      qty,
      unitPriceOre,
      grossOre,
    });
  }

  const shippingFeeOre = Math.max(0, toOre(siteConfig.shippingFee || 0));
  const freeShippingThresholdOre = Math.max(0, toOre(siteConfig.freeShippingThreshold || 0));
  const baseShippingOre = freeShippingThresholdOre > 0 && subtotalOre >= freeShippingThresholdOre
    ? 0
    : shippingFeeOre;

  const initialRemaining = baseLines.map((l) => l.grossOre);

  // 1. Find single best applicable automatic promotion
  let bestAuto = null;
  let bestAutoEffect = null;

  for (const d of discounts) {
    if (d.kind !== 'automatic') continue;
    const check = validateDiscount(d, { now, lines: baseLines, subtotalOre });
    if (!check.valid) continue;
    const effect = computeDiscountEffect(d, baseLines, initialRemaining, baseShippingOre);
    if (effect.totalSavingsOre <= 0 && !effect.freeShipping) continue;
    if (
      !bestAuto ||
      effect.totalSavingsOre > bestAutoEffect.totalSavingsOre ||
      (effect.totalSavingsOre === bestAutoEffect.totalSavingsOre && String(d.id) < String(bestAuto.id))
    ) {
      bestAuto = d;
      bestAutoEffect = effect;
    }
  }

  // 2. Evaluate optional discount code
  const rawCode = typeof code === 'string' ? code.trim() : '';
  const codeStatus = { input: rawCode, valid: false, reason: null };
  let validCodeDiscount = null;

  if (rawCode) {
    const normalized = rawCode.toUpperCase();
    const matched = discounts.find(
      (d) => d.kind === 'code' && typeof d.code === 'string' && d.code.trim().toUpperCase() === normalized
    );
    if (!matched) {
      codeStatus.reason = 'not_found';
    } else {
      const check = validateDiscount(matched, { now, lines: baseLines, subtotalOre });
      if (!check.valid) {
        codeStatus.reason = check.reason;
      } else {
        codeStatus.valid = true;
        codeStatus.reason = null;
        validCodeDiscount = matched;
      }
    }
  }

  // 3. Combine automatic & code according to combinable rules
  const appliedDiscounts = [];
  const totalLineDiscountsOre = new Array(baseLines.length).fill(0);
  let shippingOre = baseShippingOre;

  function applyEffect(discount, effect) {
    for (let i = 0; i < baseLines.length; i += 1) {
      totalLineDiscountsOre[i] += effect.lineDiscountsOre[i];
    }
    if (effect.freeShipping) {
      shippingOre = 0;
    }
    appliedDiscounts.push(formatAppliedDiscount(discount, effect));
  }

  if (bestAuto && validCodeDiscount) {
    if (validCodeDiscount.combinable === true) {
      // Apply automatic first, then stack code on remaining discounted amounts
      applyEffect(bestAuto, bestAutoEffect);
      const afterAutoRemaining = baseLines.map((l, i) => l.grossOre - totalLineDiscountsOre[i]);
      const stackedCodeEffect = computeDiscountEffect(
        validCodeDiscount,
        baseLines,
        afterAutoRemaining,
        shippingOre
      );
      applyEffect(validCodeDiscount, stackedCodeEffect);
    } else {
      // Non-combinable: pick whichever gives greater total savings
      const codeAloneEffect = computeDiscountEffect(
        validCodeDiscount,
        baseLines,
        initialRemaining,
        baseShippingOre
      );
      if (codeAloneEffect.totalSavingsOre >= bestAutoEffect.totalSavingsOre) {
        applyEffect(validCodeDiscount, codeAloneEffect);
      } else {
        applyEffect(bestAuto, bestAutoEffect);
      }
    }
  } else if (bestAuto) {
    applyEffect(bestAuto, bestAutoEffect);
  } else if (validCodeDiscount) {
    const codeEffect = computeDiscountEffect(
      validCodeDiscount,
      baseLines,
      initialRemaining,
      baseShippingOre
    );
    applyEffect(validCodeDiscount, codeEffect);
  }

  const promoDiscountOre = totalLineDiscountsOre.reduce((sum, v) => sum + v, 0);

  // 4. Evaluate Loyalty & Streak ("Vaskmedmeg Club") if configured
  const loyalty = evaluateLoyalty({
    loyaltyConfig,
    userProfile,
    subtotalOre,
    existingDiscountOre: promoDiscountOre,
    shippingOre,
    usePoints,
  });

  const loyaltyDiscountOre = toOre(loyalty.tierSavings) + toOre(loyalty.pointsSavings);
  if (loyaltyDiscountOre > 0) {
    const afterPromoRemaining = baseLines.map((l, i) => l.grossOre - totalLineDiscountsOre[i]);
    const loyaltyLineDiscounts = distributeOreProportionally(loyaltyDiscountOre, afterPromoRemaining);
    for (let i = 0; i < baseLines.length; i += 1) {
      totalLineDiscountsOre[i] += loyaltyLineDiscounts[i];
    }
  }
  if (loyalty.freeShippingFromTier) {
    shippingOre = 0;
  }

  const discountTotalOre = totalLineDiscountsOre.reduce((sum, v) => sum + v, 0);
  const totalOre = Math.max(0, subtotalOre - discountTotalOre + shippingOre);
  const amountToFreeShippingOre = freeShippingThresholdOre > 0
    ? Math.max(0, freeShippingThresholdOre - subtotalOre)
    : 0;

  const lines = baseLines.map((l, i) => {
    const discOre = totalLineDiscountsOre[i];
    const lineTotalOre = l.grossOre - discOre;
    return {
      id: l.id,
      title: l.title,
      image: l.image,
      category: l.category,
      sku: l.sku,
      qty: l.qty,
      unitPrice: fromOre(l.unitPriceOre),
      lineTotal: fromOre(lineTotalOre),
      discount: fromOre(discOre),
      // Internal øre helpers not serialized if callers strip them, kept clean via public projection
      _lineTotalOre: lineTotalOre,
      _unitPriceOre: l.unitPriceOre,
    };
  });

  return {
    lines: lines.map(({ _lineTotalOre, _unitPriceOre, sku, ...pub }) => pub),
    _detailedLines: lines,
    subtotal: fromOre(subtotalOre),
    discounts: appliedDiscounts,
    discountTotal: fromOre(discountTotalOre),
    shipping: fromOre(shippingOre),
    total: fromOre(totalOre),
    _totalsOre: {
      subtotalOre,
      discountTotalOre,
      shippingOre,
      totalOre,
    },
    code: codeStatus,
    loyalty,
    freeShippingThreshold: fromOre(freeShippingThresholdOre),
    amountToFreeShipping: fromOre(amountToFreeShippingOre),
  };
}

function listPublicPromotions({ discounts = [], siteConfig = {}, loyaltyConfig = null, now: nowInput }) {
  const now = toDate(nowInput) || new Date();
  const promotions = [];

  for (const d of discounts) {
    if (d.kind !== 'automatic' || d.active !== true) continue;
    const endBound = toDate(d.endsAt);
    if (endBound && now > endBound) continue;

    const sched = evaluateSchedule(d.schedule, now, { startsAt: d.startsAt, endsAt: d.endsAt });
    promotions.push({
      id: d.id,
      title: d.title || '',
      badge: d.badge || '',
      type: d.type,
      value: Number(d.value || 0),
      appliesTo: d.appliesTo || 'all',
      categories: Array.isArray(d.categories) ? d.categories : [],
      productIds: Array.isArray(d.productIds) ? d.productIds : [],
      minSubtotal: Number(d.minSubtotal || 0),
      startsAt: toDate(d.startsAt)?.toISOString() || null,
      endsAt: endBound?.toISOString() || null,
      schedule: d.schedule || null,
      activeNow: sched.activeNow,
      currentEndsAt: sched.currentEndsAt,
      nextStartsAt: sched.nextStartsAt,
    });
  }

  const normalizedLoyalty = normalizeLoyaltyConfig(loyaltyConfig);

  return {
    promotions,
    shipping: {
      fee: Number(siteConfig.shippingFee || 0),
      freeShippingThreshold: Number(siteConfig.freeShippingThreshold || 0),
    },
    loyalty: {
      enabled: normalizedLoyalty.enabled,
      krPerPoint: normalizedLoyalty.krPerPoint,
      pointsPerNok: normalizedLoyalty.pointsPerNok,
      minRedeemPoints: normalizedLoyalty.minRedeemPoints,
      minOrderForRedeem: normalizedLoyalty.minOrderForRedeem,
      maxDiscountPctOfCart: normalizedLoyalty.maxDiscountPctOfCart,
      stackWithPromotions: normalizedLoyalty.stackWithPromotions,
      requireActiveSubscription: normalizedLoyalty.requireActiveSubscription,
      subscriberPointsMultiplier: normalizedLoyalty.subscriberPointsMultiplier,
      tiers: normalizedLoyalty.tiers,
    },
    serverTime: now.toISOString(),
  };
}

function computeMod10CheckDigit(digits) {
  let sum = 0;
  let weight = 2;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    const product = Number(digits[i]) * weight;
    sum += product > 9 ? Math.floor(product / 10) + (product % 10) : product;
    weight = weight === 2 ? 1 : 2;
  }
  return (10 - (sum % 10)) % 10;
}

function generateKid(seedDigits) {
  let base;
  if (seedDigits !== undefined && seedDigits !== null) {
    base = String(seedDigits).replace(/\D/g, '').padStart(8, '0').slice(-8);
  } else {
    const n = Math.floor(10000000 + Math.random() * 90000000);
    base = String(n);
  }
  const check = computeMod10CheckDigit(base);
  return `${base}${check}`;
}

function validateKid(kid) {
  if (typeof kid !== 'string' || !/^\d{9}$/.test(kid)) return false;
  const base = kid.slice(0, 8);
  const expected = computeMod10CheckDigit(base);
  return Number(kid[8]) === expected;
}

function buildStripeLineItems(detailedLines, shippingOre, expectedTotalOre) {
  const lineItems = [];
  for (const line of detailedLines) {
    const lineTotalOre = line._lineTotalOre;
    const qty = line.qty;
    const images = typeof line.image === 'string' && /^https:\/\//.test(line.image) ? [line.image] : [];

    if (lineTotalOre % qty === 0) {
      lineItems.push({
        price_data: {
          currency: 'nok',
          product_data: {
            name: line.title,
            ...(images.length ? { images } : {}),
          },
          unit_amount: lineTotalOre / qty,
        },
        quantity: qty,
      });
    } else {
      // Avoid per-unit integer division rounding drift by billing exact discounted line total
      lineItems.push({
        price_data: {
          currency: 'nok',
          product_data: {
            name: `${line.title} (${qty} stk)`,
            ...(images.length ? { images } : {}),
          },
          unit_amount: lineTotalOre,
        },
        quantity: 1,
      });
    }
  }

  if (shippingOre > 0) {
    lineItems.push({
      price_data: {
        currency: 'nok',
        product_data: { name: 'Frakt' },
        unit_amount: shippingOre,
      },
      quantity: 1,
    });
  }

  // Final safety adjustment if any 1-øre delta exists
  const currentSum = lineItems.reduce((sum, li) => sum + li.price_data.unit_amount * li.quantity, 0);
  const delta = expectedTotalOre - currentSum;
  if (delta !== 0 && lineItems.length > 0) {
    const singleIdx = lineItems.findIndex((li) => li.quantity === 1 && li.price_data.unit_amount + delta >= 0);
    if (singleIdx >= 0) {
      lineItems[singleIdx].price_data.unit_amount += delta;
    }
  }

  return lineItems;
}

module.exports = {
  OSLO_TZ,
  DEFAULT_LOYALTY_CONFIG,
  normalizeLoyaltyConfig,
  evaluateLoyalty,
  toDate,
  toOsloParts,
  osloWallTimeToUtc,
  parseTimeHHMM,
  evaluateSchedule,
  validateDiscount,
  calculateQuote,
  listPublicPromotions,
  generateKid,
  validateKid,
  buildStripeLineItems,
  toOre,
  fromOre,
};
