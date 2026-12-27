// -----------------------------------------------------------------------------
// Firestore data access & margin-protection simulator for Vaskmedmeg Club
// (Loyalty & Streak) in the admin dashboard.
// -----------------------------------------------------------------------------

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from '../firebase.js';

export const LOYALTY_CONFIG_DOC = ['settings', 'loyaltyConfig'];

export const REWARD_TYPES = [
  'early_happy_hour',
  'free_shipping',
  'percent',
  'free_gift',
];

export const DEFAULT_TIERS = [
  {
    id: 'bronze',
    name: 'Bronse',
    minStreak: 30,
    rewardType: 'early_happy_hour',
    value: 0,
    minOrder: 0,
    badge: '🥉 Bronse',
    active: true,
  },
  {
    id: 'silver',
    name: 'Sølv',
    minStreak: 60,
    rewardType: 'free_shipping',
    value: 0,
    minOrder: 499,
    badge: '🥈 Sølv',
    active: true,
  },
  {
    id: 'gold',
    name: 'Gull VIP',
    minStreak: 100,
    rewardType: 'percent',
    value: 10,
    minOrder: 499,
    badge: '🥇 Gull VIP',
    active: true,
  },
  {
    id: 'diamond',
    name: 'Diamant',
    minStreak: 200,
    rewardType: 'free_gift',
    value: 0,
    minOrder: 799,
    badge: '💎 Diamant',
    active: true,
  },
];

export const DEFAULT_LOYALTY_CONFIG = {
  enabled: false,
  pointsPerNok: 0.1, // 1 poeng per 10 kr
  krPerPoint: 0.1, // 10 kr per 100 poeng
  minRedeemPoints: 250,
  minOrderForRedeem: 599,
  maxDiscountPctOfCart: 15,
  subscriberPointsMultiplier: 2,
  stackWithPromotions: false,
  requireActiveSubscription: false,
  tiers: DEFAULT_TIERS,
};

function clampNumber(val, fallback, min = 0, max = Number.POSITIVE_INFINITY) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function normaliseTier(raw = {}, index = 0) {
  const rewardType = REWARD_TYPES.includes(raw.rewardType)
    ? raw.rewardType
    : 'percent';
  const name = String(raw.name ?? '').trim() || `Nivå ${index + 1}`;
  const id =
    String(raw.id ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '') || `tier_${Date.now()}_${index}`;

  return {
    id,
    name,
    minStreak: Math.round(clampNumber(raw.minStreak, 30, 1, 3650)),
    rewardType,
    value:
      rewardType === 'percent'
        ? clampNumber(raw.value, 0, 0, 80)
        : clampNumber(raw.value, 0, 0, 10000),
    minOrder: Math.round(clampNumber(raw.minOrder, 0, 0, 100000)),
    badge: String(raw.badge ?? '').trim() || name,
    active: raw.active !== false,
  };
}

export function normaliseLoyaltyConfig(raw = {}) {
  const rawTiers = Array.isArray(raw.tiers) ? raw.tiers : DEFAULT_TIERS;
  return {
    enabled: raw.enabled === true,
    pointsPerNok: clampNumber(raw.pointsPerNok, DEFAULT_LOYALTY_CONFIG.pointsPerNok, 0, 100),
    krPerPoint: clampNumber(raw.krPerPoint, DEFAULT_LOYALTY_CONFIG.krPerPoint, 0, 100),
    minRedeemPoints: Math.round(
      clampNumber(raw.minRedeemPoints, DEFAULT_LOYALTY_CONFIG.minRedeemPoints, 0, 1000000),
    ),
    minOrderForRedeem: Math.round(
      clampNumber(raw.minOrderForRedeem, DEFAULT_LOYALTY_CONFIG.minOrderForRedeem, 0, 100000),
    ),
    maxDiscountPctOfCart: clampNumber(
      raw.maxDiscountPctOfCart,
      DEFAULT_LOYALTY_CONFIG.maxDiscountPctOfCart,
      1,
      100,
    ),
    subscriberPointsMultiplier: clampNumber(
      raw.subscriberPointsMultiplier,
      DEFAULT_LOYALTY_CONFIG.subscriberPointsMultiplier,
      1,
      10,
    ),
    stackWithPromotions: raw.stackWithPromotions === true,
    requireActiveSubscription: raw.requireActiveSubscription === true,
    tiers: rawTiers.map((tier, idx) => normaliseTier(tier, idx)),
  };
}

export async function getLoyaltyConfig() {
  const ref = doc(db, ...LOYALTY_CONFIG_DOC);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    return { exists: false, config: normaliseLoyaltyConfig(DEFAULT_LOYALTY_CONFIG) };
  }
  return { exists: true, config: normaliseLoyaltyConfig(snap.data()) };
}

export async function saveLoyaltyConfig(config) {
  const clean = normaliseLoyaltyConfig(config);
  const ref = doc(db, ...LOYALTY_CONFIG_DOC);
  await setDoc(
    ref,
    {
      ...clean,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
  return clean;
}

export function matchStreakTier(streakCount, tiers = []) {
  const days = Number(streakCount ?? 0);
  if (!Number.isFinite(days) || days <= 0 || !Array.isArray(tiers)) return null;
  const eligible = tiers
    .filter((t) => t && t.active !== false && days >= Number(t.minStreak ?? 0))
    .sort((a, b) => Number(b.minStreak ?? 0) - Number(a.minStreak ?? 0));
  return eligible[0] || null;
}

/**
 * Estimates average loyalty cost as % of revenue so the shop owner can tune
 * earn/redeem rates and streak tiers without eroding profit margins.
 */
export function computeMarginSimulation(config) {
  const c = normaliseLoyaltyConfig(config);

  // Base cashback rate from points: pointsPerNok * krPerPoint * 100%
  const basePointsPct = c.pointsPerNok * c.krPerPoint * 100;

  // Assume ~30% of shoppers hold an active app subscription and ~65% redemption rate
  const subShare = 0.3;
  const avgMultiplier = 1 + subShare * Math.max(0, c.subscriberPointsMultiplier - 1);
  const effectivePointsPct = basePointsPct * avgMultiplier;

  // Weighted streak tier cost estimate based on realistic streak-attainment share
  let tierWeightedPct = 0;
  for (const tier of c.tiers) {
    if (!tier.active) continue;
    const days = Number(tier.minStreak || 0);
    // Higher streaks are reached by a smaller share of orders
    const reachWeight =
      days >= 180 ? 0.04 : days >= 90 ? 0.1 : days >= 50 ? 0.16 : 0.22;

    if (tier.rewardType === 'percent') {
      tierWeightedPct += Number(tier.value || 0) * reachWeight;
    } else if (tier.rewardType === 'free_shipping') {
      // ~79 kr shipping on ~650 kr average order ≈ 12%, only for orders below free-ship
      tierWeightedPct += 6 * reachWeight;
    } else if (tier.rewardType === 'free_gift') {
      // Small gift cost (~45 kr COGS on ~850 kr order ≈ 5.3%)
      tierWeightedPct += 5.5 * reachWeight;
    } else if (tier.rewardType === 'early_happy_hour') {
      tierWeightedPct += 1.5 * reachWeight;
    }
  }

  // Stacking with Happy Hour / promo codes increases effective margin pressure
  const stackingExposure = c.stackWithPromotions ? 2.5 : 0;

  const rawEstimatedPct = effectivePointsPct + tierWeightedPct + stackingExposure;
  const estimatedCostPct = Math.round(rawEstimatedPct * 10) / 10;

  let health = 'healthy';
  if (estimatedCostPct > 12) {
    health = 'high';
  } else if (estimatedCostPct > 6) {
    health = 'moderate';
  }

  return {
    basePointsPct: Math.round(basePointsPct * 10) / 10,
    tierWeightedPct: Math.round(tierWeightedPct * 10) / 10,
    estimatedCostPct,
    maxDiscountPctOfCart: c.maxDiscountPctOfCart,
    minOrderForRedeem: c.minOrderForRedeem,
    stackWithPromotions: c.stackWithPromotions,
    health, // 'healthy' | 'moderate' | 'high'
  };
}

export async function listTopLoyaltyMembers(limitCount = 10) {
  const usersRef = collection(db, 'users');
  let docs = [];

  try {
    const q = query(usersRef, orderBy('points', 'desc'), limit(limitCount));
    const snap = await getDocs(q);
    docs = snap.docs;
  } catch {
    // Fallback if points field isn't indexed or sparse
    const snap = await getDocs(usersRef);
    docs = snap.docs;
  }

  return docs
    .map((d) => {
      const data = d.data() || {};
      const first = String(data.firstName ?? '').trim();
      const last = String(data.lastName ?? '').trim();
      const fullName = [first, last].filter(Boolean).join(' ') || String(data.displayName ?? '').trim();
      return {
        id: d.id,
        name: fullName || String(data.email ?? '').split('@')[0] || 'Medlem',
        email: String(data.email ?? '').trim(),
        points: Math.max(0, Math.floor(Number(data.points ?? 0) || 0)),
        streakCount: Math.max(0, Math.floor(Number(data.streakCount ?? 0) || 0)),
        isSubscriber: Boolean(data.isSubscribed || data.subscriptionActive || data.isPro),
      };
    })
    .filter((u) => u.points > 0 || u.streakCount > 0)
    .sort((a, b) => b.points - a.points || b.streakCount - a.streakCount)
    .slice(0, limitCount);
}
