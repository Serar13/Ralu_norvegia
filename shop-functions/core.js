'use strict';

const {
  calculateQuote,
  listPublicPromotions,
  generateKid,
  buildStripeLineItems,
  toOre,
  fromOre,
} = require('./pricing');

const ALLOWED_ORIGINS = new Set([
  'https://ralunorvegia.web.app',
  'https://ralunorvegia.firebaseapp.com',
  'https://ralunorvegia-admin.web.app',
  'https://ralunorvegia-admin.firebaseapp.com',
  'https://vaskmedmeg.no',
  'https://www.vaskmedmeg.no',
]);

const LOCALHOST_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1):51[7-8][0-9]$/;
const FALLBACK_BASE_URL = 'https://ralunorvegia.web.app/';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_PAYMENT_METHODS = new Set(['stripe', 'vipps', 'bank_transfer']);

function originAllowed(origin) {
  if (!origin || typeof origin !== 'string') return false;
  return ALLOWED_ORIGINS.has(origin) || LOCALHOST_ORIGIN_RE.test(origin);
}

function sanitizeRedirectUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return FALLBACK_BASE_URL;
  try {
    const parsed = new URL(rawUrl.trim());
    const origin = parsed.origin;
    if (ALLOWED_ORIGINS.has(origin) && parsed.protocol === 'https:') {
      return parsed.toString();
    }
    if (LOCALHOST_ORIGIN_RE.test(origin)) {
      return parsed.toString();
    }
  } catch {
    // Fall through to fallback
  }
  return FALLBACK_BASE_URL;
}

function buildSuccessUrl(rawSuccessUrl, orderId) {
  const safe = sanitizeRedirectUrl(rawSuccessUrl);
  const withoutHash = safe.split('#')[0];
  return `${withoutHash}#/order-success?session_id={CHECKOUT_SESSION_ID}&order_id=${encodeURIComponent(orderId)}`;
}

class ShopError extends Error {
  constructor(code, status = 400, extra = {}) {
    super(code);
    this.name = 'ShopError';
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

function validateItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new ShopError('invalid_items', 400);
  }
  if (items.length > 50) {
    throw new ShopError('too_many_items', 400);
  }
  const merged = new Map();
  for (const item of items) {
    if (!item || typeof item !== 'object') throw new ShopError('invalid_items', 400);
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const qty = Number(item.qty);
    if (!id || !Number.isInteger(qty) || qty < 1 || qty > 99) {
      throw new ShopError('invalid_qty', 400);
    }
    const nextQty = (merged.get(id) || 0) + qty;
    if (nextQty > 99) throw new ShopError('invalid_qty', 400);
    merged.set(id, nextQty);
  }
  return [...merged.entries()].map(([id, qty]) => ({ id, qty }));
}

function validateCustomer(customer) {
  if (!customer || typeof customer !== 'object') {
    throw new ShopError('invalid_customer', 400);
  }
  const name = typeof customer.name === 'string' ? customer.name.trim() : '';
  const email = typeof customer.email === 'string' ? customer.email.trim() : '';
  const address = typeof customer.address === 'string' ? customer.address.trim() : '';
  const phone = typeof customer.phone === 'string' ? customer.phone.trim() : '';
  const note = typeof customer.note === 'string' ? customer.note.trim() : '';

  if (!name || !EMAIL_RE.test(email) || !address) {
    throw new ShopError('invalid_customer', 400);
  }
  return { name, email, phone, address, note };
}

function isPaymentMethodTypeRejection(err) {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  const param = String(err.param || '').toLowerCase();
  return (
    param === 'payment_method_types' ||
    msg.includes('payment_method_types') ||
    msg.includes('payment method type') ||
    msg.includes('vipps') ||
    msg.includes('klarna')
  );
}

function createShopService({ store, stripeFactory, now = () => new Date(), kidGenerator = generateKid }) {
  async function loadCatalogAndConfig(uid = null) {
    const [products, discounts, siteConfig, loyaltyConfig, userProfile] = await Promise.all([
      store.listProducts(),
      store.listDiscounts(),
      store.getSiteConfig(),
      store.getLoyaltyConfig ? store.getLoyaltyConfig() : Promise.resolve(null),
      uid && store.getUserProfile ? store.getUserProfile(uid) : Promise.resolve(null),
    ]);
    const productsById = new Map(products.map((p) => [p.id, p]));
    return {
      productsById,
      discounts,
      siteConfig: siteConfig || {},
      loyaltyConfig: loyaltyConfig || null,
      userProfile: userProfile || null,
    };
  }

  async function getPromotions() {
    const [discounts, siteConfig, loyaltyConfig] = await Promise.all([
      store.listDiscounts(),
      store.getSiteConfig(),
      store.getLoyaltyConfig ? store.getLoyaltyConfig() : Promise.resolve(null),
    ]);
    return listPublicPromotions({
      discounts,
      siteConfig: siteConfig || {},
      loyaltyConfig: loyaltyConfig || null,
      now: now(),
    });
  }

  async function quote(body, context = {}) {
    const items = validateItems(body?.items);
    const code = typeof body?.code === 'string' ? body.code : '';
    const uid = typeof context?.uid === 'string' && context.uid.trim() ? context.uid.trim() : null;
    const usePoints = Math.max(0, Math.floor(Number(body?.usePoints || 0)));
    const { productsById, discounts, siteConfig, loyaltyConfig, userProfile } = await loadCatalogAndConfig(uid);

    let result;
    try {
      result = calculateQuote({
        items,
        productsById,
        discounts,
        siteConfig,
        code,
        now: now(),
        loyaltyConfig,
        userProfile,
        usePoints,
      });
    } catch (err) {
      if (err.code === 'product_unavailable') {
        throw new ShopError('product_unavailable', 400, { productId: err.productId });
      }
      throw err;
    }

    const { _detailedLines, _totalsOre, ...publicQuote } = result;
    return publicQuote;
  }

  async function checkout(body, context = {}) {
    const items = validateItems(body?.items);
    const customer = validateCustomer(body?.customer);
    const paymentMethod = typeof body?.paymentMethod === 'string' ? body.paymentMethod.trim() : '';
    if (!VALID_PAYMENT_METHODS.has(paymentMethod)) {
      throw new ShopError('invalid_payment_method', 400);
    }
    const code = typeof body?.code === 'string' ? body.code : '';
    const uid = typeof context?.uid === 'string' && context.uid.trim() ? context.uid.trim() : null;
    const usePoints = Math.max(0, Math.floor(Number(body?.usePoints || 0)));

    const { productsById, discounts, siteConfig, loyaltyConfig, userProfile } = await loadCatalogAndConfig(uid);

    // Check product availability & inventory before pricing/creating anything
    for (const item of items) {
      const product = productsById.get(item.id);
      if (!product || product.active === false) {
        throw new ShopError('product_unavailable', 400, { productId: item.id });
      }
      const stock = Number(product.inventory ?? 0);
      if (!Number.isFinite(stock) || stock < item.qty) {
        throw new ShopError('insufficient_stock', 409, { productId: item.id });
      }
    }

    const quoted = calculateQuote({
      items,
      productsById,
      discounts,
      siteConfig,
      code,
      now: now(),
      loyaltyConfig,
      userProfile,
      usePoints,
    });
    const nowDate = now();
    const nowMs = nowDate.getTime();
    const appliedDiscountCode = quoted.discounts.find((d) => d.kind === 'code')?.code || null;

    const orderLoyalty =
      uid && quoted.loyalty && quoted.loyalty.enabled
        ? {
            uid,
            pointsUsed: quoted.loyalty.pointsApplied || 0,
            pointsSavings: quoted.loyalty.pointsSavings || 0,
            tierId: quoted.loyalty.tier?.id || null,
            tierName: quoted.loyalty.tier?.name || null,
            tierSavings: quoted.loyalty.tierSavings || 0,
            freeGift: Boolean(quoted.loyalty.freeGiftFromTier),
            pointsEarned: quoted.loyalty.pointsEarned || 0,
          }
        : null;

    const orderItems = quoted._detailedLines.map((line) => ({
      productId: line.id,
      title: line.title,
      price: fromOre(Math.round(line._lineTotalOre / line.qty)),
      originalPrice: line.unitPrice,
      qty: line.qty,
      lineTotal: line.lineTotal,
      image: line.image,
      sku: line.sku,
      category: line.category,
    }));

    const orderDiscounts = quoted.discounts.map((d) => ({
      id: d.id,
      title: d.title,
      code: d.code,
      type: d.type,
      amount: d.amount,
    }));

    if (paymentMethod === 'bank_transfer') {
      const kid = kidGenerator();
      const orderId = store.newOrderId();
      const orderDoc = {
        customer: {
          ...customer,
          paymentMethod: 'bank_transfer',
          paymentStatus: 'pending_bank_transfer',
          paymentReference: kid,
        },
        items: orderItems,
        subtotal: quoted.subtotal,
        discountTotal: quoted.discountTotal,
        discounts: orderDiscounts,
        discountCode: appliedDiscountCode,
        ...(orderLoyalty ? { loyalty: orderLoyalty } : {}),
        shipping: quoted.shipping,
        total: quoted.total,
        currency: 'NOK',
        status: 'new',
        paymentMethod: 'bank_transfer',
        source: 'site',
        timeline: [{ at: nowMs, type: 'created', text: 'Bestilling opprettet' }],
      };

      await store.createBankTransferOrder({
        orderId,
        orderDoc,
        items: orderItems,
        discountIds: orderDiscounts.map((d) => d.id),
        loyalty: orderLoyalty,
      });

      await store.addEvent({
        type: 'order_created',
        source: 'site',
        data: {
          orderId,
          total: quoted.total,
          paymentMethod: 'bank_transfer',
          discountCode: appliedDiscountCode,
        },
      });

      return {
        orderId,
        kid,
        total: quoted.total,
        bankAccount: siteConfig.bankAccount || '',
        ...(orderLoyalty ? { loyalty: orderLoyalty } : {}),
      };
    }

    // Stripe / Vipps flow
    const privateConfig = await store.getPrivateConfig();
    const stripeSecretKey = privateConfig?.stripeSecretKey || '';
    if (!stripeSecretKey) {
      throw new ShopError('stripe_not_configured', 409);
    }

    const orderId = store.newOrderId();
    const orderDoc = {
      customer: {
        ...customer,
        paymentMethod,
        paymentStatus: 'pending_payment',
        paymentReference: '',
      },
      items: orderItems,
      subtotal: quoted.subtotal,
      discountTotal: quoted.discountTotal,
      discounts: orderDiscounts,
      discountCode: appliedDiscountCode,
      ...(orderLoyalty ? { loyalty: orderLoyalty } : {}),
      shipping: quoted.shipping,
      total: quoted.total,
      currency: 'NOK',
      status: 'new',
      paymentMethod,
      source: 'site',
      timeline: [{ at: nowMs, type: 'created', text: 'Bestilling opprettet' }],
    };

    const stripe = stripeFactory(stripeSecretKey);
    const lineItems = buildStripeLineItems(
      quoted._detailedLines,
      quoted._totalsOre.shippingOre,
      quoted._totalsOre.totalOre
    );
    const successUrl = buildSuccessUrl(body?.successUrl, orderId);
    const cancelUrl = sanitizeRedirectUrl(body?.cancelUrl);

    const sessionPayload = {
      payment_method_types: ['card', 'vipps', 'klarna'],
      line_items: lineItems,
      mode: 'payment',
      customer_email: customer.email,
      metadata: { orderId },
      success_url: successUrl,
      cancel_url: cancelUrl,
    };

    let session;
    try {
      session = await stripe.checkout.sessions.create(sessionPayload);
    } catch (err) {
      if (isPaymentMethodTypeRejection(err)) {
        session = await stripe.checkout.sessions.create({
          ...sessionPayload,
          payment_method_types: ['card'],
        });
      } else {
        throw err;
      }
    }

    await store.createOrder(orderId, orderDoc);
    await store.addEvent({
      type: 'order_created',
      source: 'site',
      data: {
        orderId,
        total: quoted.total,
        paymentMethod,
        discountCode: appliedDiscountCode,
      },
    });

    return {
      url: session.url,
      orderId,
      total: quoted.total,
      ...(orderLoyalty ? { loyalty: orderLoyalty } : {}),
    };
  }

  async function stripeWebhook({ rawBody, signature }) {
    if (!signature || !rawBody) {
      throw new ShopError('invalid_webhook_signature', 400);
    }

    const privateConfig = await store.getPrivateConfig();
    const stripeSecretKey = privateConfig?.stripeSecretKey || '';
    const stripeWebhookSecret = privateConfig?.stripeWebhookSecret || '';

    if (!stripeSecretKey || !stripeWebhookSecret) {
      throw new ShopError('webhook_not_configured', 400);
    }

    const stripe = stripeFactory(stripeSecretKey);
    let event;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, stripeWebhookSecret);
    } catch {
      throw new ShopError('invalid_webhook_signature', 400);
    }

    const nowMs = now().getTime();

    if (event.type === 'checkout.session.completed') {
      const session = event.data?.object || {};
      const orderId = session.metadata?.orderId;
      if (!orderId) return { received: true };

      const paymentIntentId = session.payment_intent || session.id || '';
      const result = await store.markOrderPaid({
        orderId,
        paymentIntentId,
        amountTotalOre: typeof session.amount_total === 'number' ? session.amount_total : null,
        nowMs,
      });

      if (result && result.updated) {
        await store.addEvent({
          type: 'order_paid',
          source: 'stripe_webhook',
          data: {
            orderId,
            paymentIntentId,
            total: typeof session.amount_total === 'number' ? fromOre(session.amount_total) : result.total,
            needsReview: result.needsReview === true,
          },
        });
      }
      return { received: true };
    }

    if (event.type === 'checkout.session.expired') {
      const session = event.data?.object || {};
      const orderId = session.metadata?.orderId;
      if (!orderId) return { received: true };

      await store.markOrderExpired({ orderId, nowMs });
      return { received: true };
    }

    return { received: true };
  }

  return {
    getPromotions,
    quote,
    checkout,
    stripeWebhook,
  };
}

module.exports = {
  ALLOWED_ORIGINS,
  originAllowed,
  sanitizeRedirectUrl,
  buildSuccessUrl,
  ShopError,
  createShopService,
  toOre,
};
