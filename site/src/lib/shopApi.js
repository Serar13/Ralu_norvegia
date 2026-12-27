// -----------------------------------------------------------------------------
// HTTP client for the Vaskmedmeg Shop API (promotions, cart quote, checkout).
// Gracefully degrades if the backend is unreachable so the storefront never breaks.
// -----------------------------------------------------------------------------

import { auth } from '../firebase.js';

const DEFAULT_SHOP_API_URL = 'https://europe-west1-ralunorvegia.cloudfunctions.net/shopApi';

async function getOptionalAuthHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  try {
    const token = await auth.currentUser?.getIdToken().catch(() => '');
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Guest checkout/quote continues without Authorization header.
  }
  return headers;
}

export function getShopApiBaseUrl() {
  const configured = import.meta.env?.VITE_SHOP_API_URL;
  return String(configured || DEFAULT_SHOP_API_URL).replace(/\/+$/, '');
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export function formatKr(value) {
  const number = Number(value ?? 0);
  if (!Number.isFinite(number)) return '0,00 kr';
  return `${number.toLocaleString('nb-NO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} kr`;
}

export function formatCountdownHMS(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '00:00:00';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export function quoteReasonToNorwegian(reason, minSubtotal) {
  switch (String(reason || '').toLowerCase()) {
    case 'not_found':
    case 'invalid_code':
      return 'Rabattkoden finnes ikke. Sjekk stavemåten og prøv igjen.';
    case 'expired':
      return 'Denne rabattkoden er utløpt.';
    case 'inactive':
    case 'paused':
      return 'Denne rabattkoden er ikke aktiv akkurat nå.';
    case 'min_subtotal':
      return minSubtotal
        ? `Handlekurven må være på minst ${Number(minSubtotal).toLocaleString('nb-NO')} kr for denne koden.`
        : 'Handlekurven oppfyller ikke minimumsbeløpet for denne rabattkoden.';
    case 'usage_limit':
    case 'limit_reached':
      return 'Denne rabattkoden har nådd maks antall bruk.';
    case 'outside_schedule':
    case 'not_started':
      return 'Denne rabattkoden gjelder kun i et bestemt tidsrom.';
    case 'not_combinable':
      return 'Koden kan ikke kombineres med aktiv Happy Hour-kampanje.';
    case 'not_applicable':
      return 'Rabattkoden gjelder ikke for produktene i handlekurven.';
    default:
      return 'Rabattkoden kunne ikke brukes akkurat nå.';
  }
}

function normalisePromotion(raw = {}) {
  return {
    id: raw.id || '',
    title: raw.title || '',
    badge: raw.badge || '',
    kind: raw.kind || 'automatic',
    type: raw.type || 'percent',
    value: Number(raw.value ?? 0),
    appliesTo: raw.appliesTo || 'all',
    categories: Array.isArray(raw.categories) ? raw.categories : [],
    productIds: Array.isArray(raw.productIds) ? raw.productIds : [],
    minSubtotal: Number(raw.minSubtotal ?? 0),
    combinable: raw.combinable === true,
    activeNow: raw.activeNow === true,
    currentEndsAt: raw.currentEndsAt || raw.endsAt || null,
    nextStartsAt: raw.nextStartsAt || raw.startsAt || null,
  };
}

/**
 * GET /promotions
 * Returns { ok, promotions, activePromotions, upcomingPromotions, shippingFee, freeShippingThreshold }
 */
export async function fetchPromotions() {
  try {
    const res = await fetchWithTimeout(`${getShopApiBaseUrl()}/promotions`, { method: 'GET' }, 5000);
    if (!res.ok) {
      return {
        ok: false,
        promotions: [],
        activePromotions: [],
        upcomingPromotions: [],
        shippingFee: null,
        freeShippingThreshold: null,
        loyalty: null,
      };
    }
    const data = await res.json();
    const rawList = Array.isArray(data.promotions)
      ? data.promotions
      : [
          ...(Array.isArray(data.active) ? data.active.map((p) => ({ ...p, activeNow: true })) : []),
          ...(Array.isArray(data.upcoming) ? data.upcoming.map((p) => ({ ...p, activeNow: false })) : []),
        ];

    const promotions = rawList.map(normalisePromotion);
    const activePromotions = promotions.filter((p) => p.activeNow);
    const upcomingPromotions = promotions.filter((p) => !p.activeNow && p.nextStartsAt);

    const shippingFee =
      data.shippingFee != null
        ? Number(data.shippingFee)
        : data.shipping?.fee != null
          ? Number(data.shipping.fee)
          : null;
    const freeShippingThreshold =
      data.freeShippingThreshold != null
        ? Number(data.freeShippingThreshold)
        : data.shipping?.freeShippingThreshold != null
          ? Number(data.shipping.freeShippingThreshold)
          : data.shipping?.freeThreshold != null
            ? Number(data.shipping.freeThreshold)
            : null;

    return {
      ok: true,
      promotions,
      activePromotions,
      upcomingPromotions,
      shippingFee,
      freeShippingThreshold,
      loyalty: data.loyalty || null,
    };
  } catch {
    return {
      ok: false,
      promotions: [],
      activePromotions: [],
      upcomingPromotions: [],
      shippingFee: null,
      freeShippingThreshold: null,
      loyalty: null,
    };
  }
}

/**
 * Compute live automatic promotional price for a single product card / detail page.
 */
export function getProductPromoPrice(product, activePromotions = []) {
  if (!product || !Array.isArray(activePromotions) || activePromotions.length === 0) return null;
  const basePrice = Number(product.priceValue);
  if (!Number.isFinite(basePrice) || basePrice <= 0) return null;

  let best = null;
  for (const promo of activePromotions) {
    if (!promo.activeNow) continue;
    if (promo.type !== 'percent' && promo.type !== 'fixed') continue;
    if (promo.value <= 0) continue;

    const applies =
      promo.appliesTo === 'all' ||
      (promo.appliesTo === 'categories' && promo.categories.includes(product.category)) ||
      (promo.appliesTo === 'products' && promo.productIds.includes(product.id));

    if (!applies) continue;

    const discounted =
      promo.type === 'percent'
        ? Math.max(0, Math.round(basePrice * (1 - promo.value / 100) * 100) / 100)
        : Math.max(0, Math.round((basePrice - promo.value) * 100) / 100);

    if (discounted < basePrice && (!best || discounted < best.discountedPrice)) {
      const defaultBadge = promo.type === 'percent' ? `-${promo.value}%` : `-${promo.value} kr`;
      best = {
        promo,
        originalPrice: basePrice,
        discountedPrice: discounted,
        formattedDiscounted: formatKr(discounted),
        formattedOriginal: formatKr(basePrice),
        badge: promo.badge || defaultBadge,
      };
    }
  }

  return best;
}

/**
 * POST /quote
 */
export async function fetchCartQuote({ items, code = '', usePoints = 0 }) {
  try {
    const cleanUsePoints = Math.max(0, Math.floor(Number(usePoints) || 0));
    const payload = {
      items: items.map((item) => ({
        id: item.id,
        qty: Number(item.qty ?? 1),
      })),
      code: String(code || '').trim().toUpperCase(),
      usePoints: cleanUsePoints,
    };

    const headers = await getOptionalAuthHeaders();
    const res = await fetchWithTimeout(
      `${getShopApiBaseUrl()}/quote`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      },
      7000,
    );

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        networkError: false,
        reason: data.reason || data.error || 'error',
        message: data.message || quoteReasonToNorwegian(data.reason, data.minSubtotal),
      };
    }

    const codeObj = data.code && typeof data.code === 'object' ? data.code : null;
    const codeErrorReason =
      (codeObj && codeObj.valid === false ? codeObj.reason : null) ||
      data.codeError?.reason ||
      data.codeStatus?.reason ||
      (data.codeValid === false ? data.reason : null);
    const codeMinSubtotal = data.codeError?.minSubtotal || data.codeStatus?.minSubtotal || data.minSubtotal;
    const appliedDiscounts = Array.isArray(data.appliedDiscounts)
      ? data.appliedDiscounts
      : Array.isArray(data.discounts)
        ? data.discounts
        : [];
    const appliedCode =
      (codeObj && codeObj.valid ? codeObj.input : '') ||
      appliedDiscounts.find((d) => d.kind === 'code')?.code ||
      data.appliedCode ||
      '';

    const loyaltyObj = data.loyalty && typeof data.loyalty === 'object' ? data.loyalty : null;
    const loyaltyDiscount = Number(
      loyaltyObj?.discount ?? loyaltyObj?.discountAmount ?? data.loyaltyDiscount ?? 0,
    );
    const pointsUsed = Number(loyaltyObj?.pointsUsed ?? data.pointsUsed ?? 0);
    const pointsEarned = Number(loyaltyObj?.pointsEarned ?? data.pointsEarned ?? 0);

    return {
      ok: true,
      subtotal: Number(data.subtotal ?? 0),
      discountTotal: Number(data.discountTotal ?? data.totalDiscount ?? 0),
      appliedDiscounts,
      shippingFee: Number(data.shippingFee ?? data.shipping ?? 0),
      freeShippingThreshold:
        data.freeShippingThreshold != null ? Number(data.freeShippingThreshold) : null,
      total: Number(data.total ?? 0),
      appliedCode,
      codeValid: codeErrorReason ? false : Boolean(appliedCode || codeObj?.valid || data.codeValid),
      codeError: codeErrorReason ? quoteReasonToNorwegian(codeErrorReason, codeMinSubtotal) : '',
      codeReason: codeErrorReason || '',
      loyalty: loyaltyObj,
      loyaltyDiscount,
      pointsUsed,
      pointsEarned,
      loyaltyTier: loyaltyObj?.tier || null,
      loyaltyBlockedReason: loyaltyObj?.blockedReason || loyaltyObj?.reason || '',
    };
  } catch {
    return { ok: false, networkError: true, reason: 'network', message: '' };
  }
}

/**
 * POST /checkout
 */
export async function submitShopCheckout({
  items,
  code = '',
  usePoints = 0,
  customer,
  paymentMethod,
  successUrl,
  cancelUrl,
}) {
  try {
    const cleanUsePoints = Math.max(0, Math.floor(Number(usePoints) || 0));
    const headers = await getOptionalAuthHeaders();
    const res = await fetchWithTimeout(
      `${getShopApiBaseUrl()}/checkout`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          items: items.map((item) => ({
            id: item.id,
            qty: Number(item.qty ?? 1),
          })),
          code: String(code || '').trim().toUpperCase(),
          usePoints: cleanUsePoints,
          customer: {
            name: String(customer.name || '').trim(),
            email: String(customer.email || '').trim(),
            phone: String(customer.phone || '').trim(),
            address: String(customer.address || '').trim(),
            note: String(customer.note || '').trim(),
          },
          paymentMethod,
          successUrl,
          cancelUrl,
        }),
      },
      15000,
    );

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        networkError: false,
        error: data.message || data.error || quoteReasonToNorwegian(data.reason) || 'Kunne ikke fullføre betalingen.',
        reason: data.reason || '',
      };
    }

    return {
      ok: true,
      orderId: data.orderId || '',
      url: data.url || '',
      paymentReference: data.kid || data.paymentReference || '',
      bankAccount: data.bankAccount || '',
      total: data.total != null ? Number(data.total) : null,
      quote: data.quote || null,
    };
  } catch {
    return {
      ok: false,
      networkError: true,
      error: 'Kunne ikke kontakte betalingsserveren akkurat nå.',
    };
  }
}
