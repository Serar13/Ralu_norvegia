'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_LOYALTY_CONFIG,
  normalizeLoyaltyConfig,
  evaluateLoyalty,
  evaluateSchedule,
  calculateQuote,
  generateKid,
  validateKid,
  buildStripeLineItems,
  toOre,
} = require('./pricing');
const {
  createShopService,
  ShopError,
  originAllowed,
  sanitizeRedirectUrl,
  buildSuccessUrl,
} = require('./core');

function makeMemoryStore(seed = {}) {
  const products = new Map((seed.products || []).map((p) => [p.id, { ...p }]));
  const discounts = new Map((seed.discounts || []).map((d) => [d.id, { ...d }]));
  const orders = new Map((seed.orders || []).map((o) => [o.id, structuredClone(o)]));
  const users = new Map((seed.users || []).map((u) => [u.uid, { ...u }]));
  const events = [];
  let seq = 1;

  return {
    products,
    discounts,
    orders,
    users,
    events,
    siteConfig: seed.siteConfig || { shippingFee: 99, freeShippingThreshold: 1000, bankAccount: '1234.56.78901' },
    privateConfig: seed.privateConfig || {},
    loyaltyConfig: seed.loyaltyConfig || null,

    newOrderId() {
      const id = `ord_${seq}`;
      seq += 1;
      return id;
    },
    async listProducts() {
      return [...products.values()];
    },
    async listDiscounts() {
      return [...discounts.values()];
    },
    async getSiteConfig() {
      return this.siteConfig;
    },
    async getPrivateConfig() {
      return this.privateConfig;
    },
    async getLoyaltyConfig() {
      return normalizeLoyaltyConfig(this.loyaltyConfig);
    },
    async getUserProfile(uid) {
      if (!uid) return null;
      const u = users.get(uid);
      if (!u) return { uid, points: 0, streakCount: 0, isSubscribed: false };
      return {
        uid,
        points: Number(u.points || 0),
        streakCount: Number(u.streakCount || 0),
        isSubscribed: Boolean(u.isSubscribed || u.subscriptionStatus === 'active'),
      };
    },
    async createOrder(orderId, orderDoc) {
      orders.set(orderId, structuredClone({ id: orderId, ...orderDoc }));
    },
    async createBankTransferOrder({ orderId, orderDoc, items, discountIds, loyalty = null }) {
      for (const it of items) {
        const p = products.get(it.productId);
        if (!p || p.active === false) throw new ShopError('product_unavailable', 400, { productId: it.productId });
        if ((p.inventory ?? 0) < it.qty) throw new ShopError('insufficient_stock', 409, { productId: it.productId });
      }
      if (loyalty && loyalty.uid && Number(loyalty.pointsUsed || 0) > 0) {
        const u = users.get(loyalty.uid);
        const currentPoints = u ? Number(u.points || 0) : 0;
        if (currentPoints < Number(loyalty.pointsUsed)) {
          throw new ShopError('insufficient_points', 409);
        }
      }
      orders.set(orderId, structuredClone({ id: orderId, ...orderDoc }));
      for (const it of items) {
        const p = products.get(it.productId);
        p.inventory = Math.max(0, Number(p.inventory ?? 0) - it.qty);
      }
      for (const id of new Set(discountIds.filter(Boolean))) {
        const d = discounts.get(id);
        if (d) d.usedCount = Number(d.usedCount ?? 0) + 1;
      }
      if (loyalty && loyalty.uid && (Number(loyalty.pointsUsed || 0) > 0 || Number(loyalty.pointsEarned || 0) > 0)) {
        const u = users.get(loyalty.uid) || { uid: loyalty.uid, points: 0, streakCount: 0, isSubscribed: false };
        u.points = Math.max(0, Number(u.points || 0) - Number(loyalty.pointsUsed || 0)) + Number(loyalty.pointsEarned || 0);
        users.set(loyalty.uid, u);
      }
    },
    async markOrderPaid({ orderId, paymentIntentId, amountTotalOre, nowMs }) {
      const order = orders.get(orderId);
      if (!order) return { updated: false };
      if (order.customer?.paymentStatus === 'paid') return { updated: false, alreadyPaid: true };

      const expectedOre = toOre(order.total || 0);
      const needsReview = typeof amountTotalOre === 'number' && amountTotalOre !== expectedOre;
      order.customer.paymentStatus = 'paid';
      order.customer.paymentReference = paymentIntentId;
      order.status = 'processing';
      order.paidAt = nowMs;
      if (needsReview) order.needsReview = true;
      order.timeline = [...(order.timeline || []), { at: nowMs, type: 'paid', text: 'Betaling bekreftet via Stripe' }];

      for (const it of order.items || []) {
        const p = products.get(it.productId);
        if (p) p.inventory = Math.max(0, Number(p.inventory ?? 0) - Number(it.qty || 0));
      }
      for (const d of order.discounts || []) {
        const disc = discounts.get(d.id);
        if (disc) disc.usedCount = Number(disc.usedCount ?? 0) + 1;
      }
      const loyalty = order.loyalty;
      if (loyalty && loyalty.uid && (Number(loyalty.pointsUsed || 0) > 0 || Number(loyalty.pointsEarned || 0) > 0)) {
        const u = users.get(loyalty.uid) || { uid: loyalty.uid, points: 0, streakCount: 0, isSubscribed: false };
        u.points = Math.max(0, Number(u.points || 0) - Number(loyalty.pointsUsed || 0)) + Number(loyalty.pointsEarned || 0);
        users.set(loyalty.uid, u);
      }
      return { updated: true, needsReview, total: order.total };
    },
    async markOrderExpired({ orderId, nowMs }) {
      const order = orders.get(orderId);
      if (!order) return;
      if (order.customer?.paymentStatus === 'paid' || order.customer?.paymentStatus === 'expired') return;
      order.status = 'cancelled';
      order.customer.paymentStatus = 'expired';
      order.timeline = [...(order.timeline || []), { at: nowMs, type: 'expired', text: 'Betalingsøkt utløpt' }];
    },
    async addEvent(ev) {
      events.push(structuredClone(ev));
    },
  };
}

// ── 1. Oslo Happy Hour & DST ────────────────────────────────────────────────

test('Oslo Happy Hour: CET (winter UTC+1) and CEST (summer UTC+2)', () => {
  const schedule = { enabled: true, days: [5], from: '18:00', to: '21:00' }; // Friday 18:00–21:00 Oslo

  // Winter: Friday 2026-01-16 17:30Z === 18:30 Oslo (CET, UTC+1) -> active
  const winterActive = evaluateSchedule(schedule, '2026-01-16T17:30:00Z');
  assert.equal(winterActive.activeNow, true);
  assert.equal(winterActive.currentEndsAt, '2026-01-16T20:00:00.000Z'); // 21:00 CET

  // Summer: Friday 2026-07-17 16:30Z === 18:30 Oslo (CEST, UTC+2) -> active
  const summerActive = evaluateSchedule(schedule, '2026-07-17T16:30:00Z');
  assert.equal(summerActive.activeNow, true);
  assert.equal(summerActive.currentEndsAt, '2026-07-17T19:00:00.000Z'); // 21:00 CEST

  // Summer before window: Friday 2026-07-17 15:30Z === 17:30 Oslo -> inactive, nextStartsAt 16:00Z
  const summerBefore = evaluateSchedule(schedule, '2026-07-17T15:30:00Z');
  assert.equal(summerBefore.activeNow, false);
  assert.equal(summerBefore.currentEndsAt, null);
  assert.equal(summerBefore.nextStartsAt, '2026-07-17T16:00:00.000Z');
});

test('Oslo Happy Hour: DST spring-forward boundary (2026-03-29)', () => {
  // Sunday 2026-03-29 clocks jump 02:00 CET -> 03:00 CEST
  const schedule = { enabled: true, days: [0], from: '01:00', to: '04:00' };

  // 00:30Z = 01:30 CET -> active, ends at 04:00 CEST = 02:00Z
  const during = evaluateSchedule(schedule, '2026-03-29T00:30:00Z');
  assert.equal(during.activeNow, true);
  assert.equal(during.currentEndsAt, '2026-03-29T02:00:00.000Z');

  // 01:30Z = 03:30 CEST -> active
  const afterJump = evaluateSchedule(schedule, '2026-03-29T01:30:00Z');
  assert.equal(afterJump.activeNow, true);
  assert.equal(afterJump.currentEndsAt, '2026-03-29T02:00:00.000Z');

  // 02:01Z = 04:01 CEST -> inactive
  const ended = evaluateSchedule(schedule, '2026-03-29T02:01:00Z');
  assert.equal(ended.activeNow, false);
});

test('Oslo Happy Hour: overnight range 22:00–02:00', () => {
  // Friday night 22:00 -> Saturday 02:00 Oslo (winter CET = UTC+1)
  const schedule = { enabled: true, days: [5], from: '22:00', to: '02:00' };

  // Friday 2026-01-16 21:30Z === Friday 22:30 Oslo -> active, ends Sat 01:00Z (02:00 CET)
  const friLate = evaluateSchedule(schedule, '2026-01-16T21:30:00Z');
  assert.equal(friLate.activeNow, true);
  assert.equal(friLate.currentEndsAt, '2026-01-17T01:00:00.000Z');

  // Saturday 2026-01-17 00:30Z === Saturday 01:30 Oslo -> STILL active from Friday's overnight window!
  const satEarly = evaluateSchedule(schedule, '2026-01-17T00:30:00Z');
  assert.equal(satEarly.activeNow, true);
  assert.equal(satEarly.currentEndsAt, '2026-01-17T01:00:00.000Z');

  // Saturday 2026-01-17 01:05Z === Saturday 02:05 Oslo -> ended, next is next Friday 21:00Z
  const satAfter = evaluateSchedule(schedule, '2026-01-17T01:05:00Z');
  assert.equal(satAfter.activeNow, false);
  assert.equal(satAfter.nextStartsAt, '2026-01-23T21:00:00.000Z');
});

test('GET /promotions only exposes active non-expired automatic promos (never codes)', async () => {
  const store = makeMemoryStore({
    discounts: [
      { id: 'auto1', title: 'Happy Hour', badge: '-20%', kind: 'automatic', type: 'percent', value: 20, active: true, schedule: { enabled: true, days: [5], from: '18:00', to: '21:00' } },
      { id: 'auto_expired', title: 'Old', kind: 'automatic', type: 'percent', value: 10, active: true, endsAt: '2025-01-01T00:00:00Z' },
      { id: 'auto_inactive', title: 'Off', kind: 'automatic', type: 'percent', value: 10, active: false },
      { id: 'secret_code', title: 'VIP', kind: 'code', code: 'SECRET50', type: 'percent', value: 50, active: true },
    ],
  });
  const svc = createShopService({ store, now: () => new Date('2026-01-16T17:30:00Z') });
  const res = await svc.getPromotions();
  assert.equal(res.promotions.length, 1);
  assert.equal(res.promotions[0].id, 'auto1');
  assert.equal(res.promotions[0].activeNow, true);
  assert.equal(res.promotions[0].code, undefined);
  assert.deepEqual(res.shipping, { fee: 99, freeShippingThreshold: 1000 });
  assert.equal(res.serverTime, '2026-01-16T17:30:00.000Z');
});

// ── 2. Pricing, Combinable, Fixed Rounding, Shipping, Invalid Codes ─────────

test('Combinable vs non-combinable discounts', () => {
  const productsById = new Map([
    ['p1', { id: 'p1', title: 'Spray', price: 200, category: 'Bad', active: true, inventory: 10 }],
  ]);
  const autoPromo = { id: 'a1', title: 'Auto 10%', kind: 'automatic', type: 'percent', value: 10, active: true };
  const combinableCode = { id: 'c1', title: 'Extra 20%', kind: 'code', code: 'EXTRA20', type: 'percent', value: 20, combinable: true, active: true };
  const nonCombBigger = { id: 'c2', title: 'Big 25%', kind: 'code', code: 'BIG25', type: 'percent', value: 25, combinable: false, active: true };
  const nonCombSmaller = { id: 'c3', title: 'Small 5%', kind: 'code', code: 'SMALL5', type: 'percent', value: 5, combinable: false, active: true };

  // Combinable: 200 -> -10% (20) = 180 -> -20% of 180 (36) = 144. Total discount = 56.
  const q1 = calculateQuote({
    items: [{ id: 'p1', qty: 1 }],
    productsById,
    discounts: [autoPromo, combinableCode],
    siteConfig: { shippingFee: 0, freeShippingThreshold: 0 },
    code: 'extra20',
    now: new Date('2026-05-01T12:00:00Z'),
  });
  assert.equal(q1.code.valid, true);
  assert.equal(q1.discountTotal, 56);
  assert.equal(q1.total, 144);
  assert.equal(q1.discounts.length, 2);

  // Non-combinable where code (25% = 50) beats auto (10% = 20)
  const q2 = calculateQuote({
    items: [{ id: 'p1', qty: 1 }],
    productsById,
    discounts: [autoPromo, nonCombBigger],
    siteConfig: { shippingFee: 0, freeShippingThreshold: 0 },
    code: 'BIG25',
    now: new Date('2026-05-01T12:00:00Z'),
  });
  assert.equal(q2.discountTotal, 50);
  assert.equal(q2.total, 150);
  assert.equal(q2.discounts.length, 1);
  assert.equal(q2.discounts[0].id, 'c2');

  // Non-combinable where auto (10% = 20) beats code (5% = 10)
  const q3 = calculateQuote({
    items: [{ id: 'p1', qty: 1 }],
    productsById,
    discounts: [autoPromo, nonCombSmaller],
    siteConfig: { shippingFee: 0, freeShippingThreshold: 0 },
    code: 'SMALL5',
    now: new Date('2026-05-01T12:00:00Z'),
  });
  assert.equal(q3.discountTotal, 20);
  assert.equal(q3.total, 180);
  assert.equal(q3.discounts.length, 1);
  assert.equal(q3.discounts[0].id, 'a1');
});

test('Fixed discount proportional rounding sums cleanly to exact øre and caps at eligible amount', () => {
  const productsById = new Map([
    ['p1', { id: 'p1', title: 'A', price: 100, category: 'Bad', active: true, inventory: 10 }],
    ['p2', { id: 'p2', title: 'B', price: 100, category: 'Bad', active: true, inventory: 10 }],
    ['p3', { id: 'p3', title: 'C', price: 100, category: 'Bad', active: true, inventory: 10 }],
  ]);
  // 100 NOK split across 3 equal items = 33.34 + 33.33 + 33.33 = 100.00
  const fixed = { id: 'f1', title: '100 kr av', kind: 'code', code: 'SAVE100', type: 'fixed', value: 100, active: true };
  const q = calculateQuote({
    items: [{ id: 'p1', qty: 1 }, { id: 'p2', qty: 1 }, { id: 'p3', qty: 1 }],
    productsById,
    discounts: [fixed],
    siteConfig: { shippingFee: 0, freeShippingThreshold: 0 },
    code: 'SAVE100',
  });
  assert.equal(q.discountTotal, 100);
  assert.equal(q.total, 200);
  const sumLinesOre = q.lines.reduce((s, l) => s + toOre(l.lineTotal), 0);
  assert.equal(sumLinesOre, toOre(q.subtotal) - toOre(q.discountTotal));

  // Fixed larger than eligible subtotal (only p1 eligible = 100, fixed = 500 -> capped at 100)
  const capped = { id: 'f2', title: '500 kr av p1', kind: 'code', code: 'BIG500', type: 'fixed', value: 500, appliesTo: 'products', productIds: ['p1'], active: true };
  const q2 = calculateQuote({
    items: [{ id: 'p1', qty: 1 }, { id: 'p2', qty: 1 }],
    productsById,
    discounts: [capped],
    siteConfig: { shippingFee: 0, freeShippingThreshold: 0 },
    code: 'BIG500',
  });
  assert.equal(q2.discountTotal, 100);
  assert.equal(q2.lines[0].lineTotal, 0);
  assert.equal(q2.lines[1].lineTotal, 100);
  assert.equal(q2.total, 100);
});

test('Free shipping discount & shipping threshold', () => {
  const productsById = new Map([
    ['p1', { id: 'p1', title: 'Soap', price: 300, category: 'Bad', active: true, inventory: 10 }],
  ]);
  const freeShip = { id: 'fs1', title: 'Fri frakt', kind: 'code', code: 'FRIFRAKT', type: 'free_shipping', value: 0, active: true };

  // Without code: shipping = 99, amountToFreeShipping = 700
  const q1 = calculateQuote({
    items: [{ id: 'p1', qty: 1 }],
    productsById,
    discounts: [freeShip],
    siteConfig: { shippingFee: 99, freeShippingThreshold: 1000 },
  });
  assert.equal(q1.shipping, 99);
  assert.equal(q1.total, 399);
  assert.equal(q1.amountToFreeShipping, 700);

  // With free_shipping code: shipping = 0, total = 300
  const q2 = calculateQuote({
    items: [{ id: 'p1', qty: 1 }],
    productsById,
    discounts: [freeShip],
    siteConfig: { shippingFee: 99, freeShippingThreshold: 1000 },
    code: 'FRIFRAKT',
  });
  assert.equal(q2.shipping, 0);
  assert.equal(q2.total, 300);
  assert.equal(q2.discounts[0].amount, 99);
});

test('All invalid discount code reasons return valid: false without failing quote', () => {
  const productsById = new Map([
    ['p1', { id: 'p1', title: 'Soap', price: 200, category: 'Bad', active: true, inventory: 10 }],
  ]);
  const now = new Date('2026-05-01T12:00:00Z'); // Friday 14:00 Oslo
  const discounts = [
    { id: 'd_inact', kind: 'code', code: 'INACT', type: 'percent', value: 10, active: false },
    { id: 'd_exp', kind: 'code', code: 'EXP', type: 'percent', value: 10, active: true, endsAt: '2026-04-01T00:00:00Z' },
    { id: 'd_fut', kind: 'code', code: 'FUT', type: 'percent', value: 10, active: true, startsAt: '2026-06-01T00:00:00Z' },
    { id: 'd_lim', kind: 'code', code: 'LIM', type: 'percent', value: 10, active: true, usageLimit: 5, usedCount: 5 },
    { id: 'd_min', kind: 'code', code: 'MIN', type: 'percent', value: 10, active: true, minSubtotal: 500 },
    { id: 'd_cat', kind: 'code', code: 'CAT', type: 'percent', value: 10, active: true, appliesTo: 'categories', categories: ['Kjøkken'] },
    { id: 'd_sch', kind: 'code', code: 'SCH', type: 'percent', value: 10, active: true, schedule: { enabled: true, days: [5], from: '18:00', to: '21:00' } },
  ];

  const cases = [
    ['NOPE', 'not_found'],
    ['INACT', 'inactive'],
    ['EXP', 'expired'],
    ['FUT', 'not_started'],
    ['LIM', 'usage_limit'],
    ['MIN', 'min_subtotal'],
    ['CAT', 'not_applicable'],
    ['SCH', 'outside_schedule'],
  ];

  for (const [code, expectedReason] of cases) {
    const q = calculateQuote({ items: [{ id: 'p1', qty: 1 }], productsById, discounts, code, now });
    assert.equal(q.code.valid, false, `Expected ${code} to be invalid`);
    assert.equal(q.code.reason, expectedReason, `Expected ${code} reason ${expectedReason}`);
    assert.equal(q.total, 200);
  }
});

// ── 3. KID Mod10 & URL/CORS Helpers ─────────────────────────────────────────

test('KID generator produces valid 9-digit mod10 Luhn numbers', () => {
  for (let i = 0; i < 20; i += 1) {
    const kid = generateKid();
    assert.match(kid, /^\d{9}$/);
    assert.equal(validateKid(kid), true);
  }
  const fixedKid = generateKid('12345678');
  assert.equal(validateKid(fixedKid), true);
  // Flipping last digit invalidates it
  const badDigit = (Number(fixedKid[8]) + 1) % 10;
  assert.equal(validateKid(`${fixedKid.slice(0, 8)}${badDigit}`), false);
});

test('CORS and redirect URL sanitization', () => {
  assert.equal(originAllowed('https://vaskmedmeg.no'), true);
  assert.equal(originAllowed('http://localhost:5173'), true);
  assert.equal(originAllowed('http://127.0.0.1:5185'), true);
  assert.equal(originAllowed('https://evil.example.com'), false);

  assert.equal(sanitizeRedirectUrl('https://evil.example.com/phish'), 'https://ralunorvegia.web.app/');
  assert.equal(
    buildSuccessUrl('https://vaskmedmeg.no/#/cart', 'ord_42'),
    'https://vaskmedmeg.no/#/order-success?session_id={CHECKOUT_SESSION_ID}&order_id=ord_42'
  );
});

// ── 4. Checkout: Inventory, Bank Transfer, Stripe ───────────────────────────

test('Checkout rejects insufficient stock (409) and inactive products (400)', async () => {
  const store = makeMemoryStore({
    products: [
      { id: 'p1', title: 'Low stock', price: 100, active: true, inventory: 2 },
      { id: 'p2', title: 'Disabled', price: 100, active: false, inventory: 10 },
    ],
  });
  const svc = createShopService({ store });
  const customer = { name: 'Ola Nordmann', email: 'ola@example.no', address: 'Storgata 1, Oslo' };

  await assert.rejects(
    () => svc.checkout({ items: [{ id: 'p1', qty: 3 }], customer, paymentMethod: 'bank_transfer' }),
    (err) => err instanceof ShopError && err.status === 409 && err.code === 'insufficient_stock' && err.extra.productId === 'p1'
  );

  await assert.rejects(
    () => svc.checkout({ items: [{ id: 'p2', qty: 1 }], customer, paymentMethod: 'bank_transfer' }),
    (err) => err instanceof ShopError && err.status === 400 && err.code === 'product_unavailable'
  );
});

test('Bank transfer checkout creates order with KID, updates inventory & discount usedCount', async () => {
  const store = makeMemoryStore({
    products: [{ id: 'p1', title: 'Gulvsåpe', price: 250, category: 'Gulv', sku: 'GS-1', active: true, inventory: 5 }],
    discounts: [{ id: 'd1', title: '10% kode', kind: 'code', code: 'VASK10', type: 'percent', value: 10, active: true, usedCount: 2 }],
    siteConfig: { shippingFee: 79, freeShippingThreshold: 1000, bankAccount: '1234.56.78901' },
  });
  const svc = createShopService({ store, now: () => new Date('2026-05-01T10:00:00Z') });

  const res = await svc.checkout({
    items: [{ id: 'p1', qty: 2 }],
    code: 'VASK10',
    customer: { name: 'Kari Nordmann', email: 'kari@example.no', phone: '99999999', address: 'Oslo 1', note: '' },
    paymentMethod: 'bank_transfer',
  });

  // Subtotal 500 - 10% (50) = 450 + 79 shipping = 529
  assert.equal(res.total, 529);
  assert.equal(res.bankAccount, '1234.56.78901');
  assert.equal(validateKid(res.kid), true);

  const order = store.orders.get(res.orderId);
  assert.equal(order.customer.paymentStatus, 'pending_bank_transfer');
  assert.equal(order.customer.paymentReference, res.kid);
  assert.equal(order.discountCode, 'VASK10');
  assert.equal(order.currency, 'NOK');
  assert.equal(order.timeline.length, 1);

  assert.equal(store.products.get('p1').inventory, 3);
  assert.equal(store.discounts.get('d1').usedCount, 3);
  assert.equal(store.events.length, 1);
  assert.equal(store.events[0].type, 'order_created');
});

test('Stripe checkout enforces secret config, exact øre total, and falls back to card when vipps/klarna rejected', async () => {
  const store = makeMemoryStore({
    products: [{ id: 'p1', title: 'Klut', price: 100, category: 'Bad', active: true, inventory: 10 }],
    discounts: [{ id: 'f1', title: '10 kr av', kind: 'code', code: 'TEN', type: 'fixed', value: 10, active: true }],
    siteConfig: { shippingFee: 49, freeShippingThreshold: 1000 },
    privateConfig: {}, // No stripe key yet
  });
  const customer = { name: 'Ola', email: 'ola@example.no', address: 'Oslo' };

  const svcNoKey = createShopService({ store });
  await assert.rejects(
    () => svcNoKey.checkout({ items: [{ id: 'p1', qty: 3 }], code: 'TEN', customer, paymentMethod: 'stripe' }),
    (err) => err instanceof ShopError && err.status === 409 && err.code === 'stripe_not_configured'
  );

  // Configure Stripe key and simulate rejection of vipps/klarna on first attempt
  store.privateConfig = { stripeSecretKey: 'sk_test_123', stripeWebhookSecret: 'whsec_123' };
  const calls = [];
  const fakeStripe = () => ({
    checkout: {
      sessions: {
        async create(payload) {
          calls.push(payload);
          if (payload.payment_method_types.includes('vipps')) {
            const err = new Error('Invalid payment_method_types: vipps not enabled');
            err.param = 'payment_method_types';
            throw err;
          }
          return { id: 'cs_test_1', url: 'https://checkout.stripe.com/pay/cs_test_1' };
        },
      },
    },
  });

  const svc = createShopService({ store, stripeFactory: fakeStripe });
  const res = await svc.checkout({
    items: [{ id: 'p1', qty: 3 }], // 300 - 10 = 290 (not divisible by 3!) + 49 shipping = 339 NOK (33900 øre)
    code: 'TEN',
    customer,
    paymentMethod: 'stripe',
    successUrl: 'https://vaskmedmeg.no/#/checkout',
    cancelUrl: 'https://vaskmedmeg.no/#/cart',
  });

  assert.equal(res.url, 'https://checkout.stripe.com/pay/cs_test_1');
  assert.equal(res.total, 339);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].payment_method_types, ['card', 'vipps', 'klarna']);
  assert.deepEqual(calls[1].payment_method_types, ['card']);

  // Verify Stripe line_items sum === 33900 øre exactly!
  const stripeSum = calls[1].line_items.reduce((s, li) => s + li.price_data.unit_amount * li.quantity, 0);
  assert.equal(stripeSum, 33900);
  assert.equal(
    calls[1].success_url,
    `https://vaskmedmeg.no/#/order-success?session_id={CHECKOUT_SESSION_ID}&order_id=${res.orderId}`
  );
});

// ── 5. Stripe Webhook: Signature Enforcement, Idempotency, Mismatch, Expiry ─

test('Stripe webhook strictly requires valid signature and webhook secret', async () => {
  const store = makeMemoryStore({
    privateConfig: { stripeSecretKey: 'sk_test_123' }, // Missing stripeWebhookSecret!
  });
  const svc = createShopService({
    store,
    stripeFactory: () => ({
      webhooks: {
        constructEvent() {
          throw new Error('bad signature');
        },
      },
    }),
  });

  // Missing secret -> 400
  await assert.rejects(
    () => svc.stripeWebhook({ rawBody: Buffer.from('{}'), signature: 't=1,v1=abc' }),
    (err) => err instanceof ShopError && err.status === 400
  );

  // Present secret but invalid signature -> 400
  store.privateConfig.stripeWebhookSecret = 'whsec_123';
  await assert.rejects(
    () => svc.stripeWebhook({ rawBody: Buffer.from('{}'), signature: 't=1,v1=invalid' }),
    (err) => err instanceof ShopError && err.status === 400 && err.code === 'invalid_webhook_signature'
  );
});

test('Stripe webhook checkout.session.completed is idempotent, updates stock/usedCount, flags mismatch', async () => {
  const store = makeMemoryStore({
    products: [{ id: 'p1', title: 'Spray', price: 200, active: true, inventory: 4 }],
    discounts: [{ id: 'd1', title: '10%', kind: 'code', code: 'SAVE', type: 'percent', value: 10, active: true, usedCount: 0 }],
    orders: [
      {
        id: 'ord_100',
        customer: { name: 'Ola', email: 'ola@example.no', paymentStatus: 'pending_payment', paymentReference: '' },
        items: [{ productId: 'p1', qty: 2 }],
        discounts: [{ id: 'd1', code: 'SAVE', amount: 40 }],
        total: 360,
        status: 'new',
        timeline: [{ at: 1000, type: 'created', text: 'Bestilling opprettet' }],
      },
      {
        id: 'ord_mismatch',
        customer: { name: 'Ola', email: 'ola@example.no', paymentStatus: 'pending_payment', paymentReference: '' },
        items: [{ productId: 'p1', qty: 1 }],
        discounts: [],
        total: 200,
        status: 'new',
        timeline: [],
      },
    ],
    privateConfig: { stripeSecretKey: 'sk_test_123', stripeWebhookSecret: 'whsec_123' },
  });

  let nextEvent;
  const svc = createShopService({
    store,
    now: () => new Date('2026-05-01T12:00:00Z'),
    stripeFactory: () => ({
      webhooks: {
        constructEvent(rawBody, sig, secret) {
          assert.equal(secret, 'whsec_123');
          assert.equal(sig, 'valid_sig');
          return nextEvent;
        },
      },
    }),
  });

  // 1st delivery
  nextEvent = {
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_1', payment_intent: 'pi_1', amount_total: 36000, metadata: { orderId: 'ord_100' } } },
  };
  await svc.stripeWebhook({ rawBody: Buffer.from('{}'), signature: 'valid_sig' });

  const order = store.orders.get('ord_100');
  assert.equal(order.status, 'processing');
  assert.equal(order.customer.paymentStatus, 'paid');
  assert.equal(order.customer.paymentReference, 'pi_1');
  assert.equal(order.needsReview, undefined);
  assert.equal(order.timeline.length, 2);
  assert.equal(store.products.get('p1').inventory, 2);
  assert.equal(store.discounts.get('d1').usedCount, 1);
  assert.equal(store.events.length, 1);
  assert.equal(store.events[0].type, 'order_paid');

  // 2nd duplicate delivery -> MUST be idempotent!
  await svc.stripeWebhook({ rawBody: Buffer.from('{}'), signature: 'valid_sig' });
  assert.equal(store.products.get('p1').inventory, 2);
  assert.equal(store.discounts.get('d1').usedCount, 1);
  assert.equal(store.events.length, 1);

  // Amount mismatch sets needsReview: true
  nextEvent = {
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_2', payment_intent: 'pi_2', amount_total: 15000, metadata: { orderId: 'ord_mismatch' } } },
  };
  await svc.stripeWebhook({ rawBody: Buffer.from('{}'), signature: 'valid_sig' });
  assert.equal(store.orders.get('ord_mismatch').needsReview, true);
});

test('Stripe webhook checkout.session.expired marks order cancelled and expired', async () => {
  const store = makeMemoryStore({
    orders: [
      {
        id: 'ord_exp',
        customer: { name: 'Ola', email: 'ola@example.no', paymentStatus: 'pending_payment' },
        items: [],
        total: 100,
        status: 'new',
        timeline: [],
      },
    ],
    privateConfig: { stripeSecretKey: 'sk_test_123', stripeWebhookSecret: 'whsec_123' },
  });

  const svc = createShopService({
    store,
    now: () => new Date('2026-05-01T12:00:00Z'),
    stripeFactory: () => ({
      webhooks: {
        constructEvent: () => ({
          type: 'checkout.session.expired',
          data: { object: { id: 'cs_exp', metadata: { orderId: 'ord_exp' } } },
        }),
      },
    }),
  });

  await svc.stripeWebhook({ rawBody: Buffer.from('{}'), signature: 'valid_sig' });
  const order = store.orders.get('ord_exp');
  assert.equal(order.status, 'cancelled');
  assert.equal(order.customer.paymentStatus, 'expired');
  assert.equal(order.timeline.length, 1);
  assert.equal(order.timeline[0].type, 'expired');
});

// ── 6. Loyalty & Streak ("Vaskmedmeg Club") ─────────────────────────────────

test('Loyalty: GET /promotions exposes normalized loyalty summary', async () => {
  const store = makeMemoryStore({
    loyaltyConfig: { enabled: true, maxDiscountPctOfCart: 12, minOrderForRedeem: 699 },
  });
  const svc = createShopService({ store, now: () => new Date('2026-05-01T12:00:00Z') });
  const res = await svc.getPromotions();
  assert.equal(res.loyalty.enabled, true);
  assert.equal(res.loyalty.maxDiscountPctOfCart, 12);
  assert.equal(res.loyalty.minOrderForRedeem, 699);
  assert.equal(res.loyalty.krPerPoint, DEFAULT_LOYALTY_CONFIG.krPerPoint);
  assert.equal(res.loyalty.pointsPerNok, DEFAULT_LOYALTY_CONFIG.pointsPerNok);
  assert.equal(res.loyalty.stackWithPromotions, false);
  assert.equal(res.loyalty.tiers.length, 4);
});

test('Loyalty: 30/60/100/200-day streak tiers apply correct benefits and respect minOrder', () => {
  const productsById = new Map([
    ['p1', { id: 'p1', title: 'Vaskepakke', price: 200, category: 'Bad', active: true, inventory: 10 }],
  ]);
  const loyaltyConfig = { ...DEFAULT_LOYALTY_CONFIG, enabled: true };
  const siteConfig = { shippingFee: 99, freeShippingThreshold: 1000 };

  // 30d -> Bronse (early_happy_hour, no direct cart discount)
  const q30 = calculateQuote({
    items: [{ id: 'p1', qty: 3 }], // 600 NOK
    productsById,
    siteConfig,
    loyaltyConfig,
    userProfile: { uid: 'u1', points: 0, streakCount: 30, isSubscribed: false },
  });
  assert.equal(q30.loyalty.tier.id, 'bronse');
  assert.equal(q30.loyalty.tierSavings, 0);
  assert.equal(q30.loyalty.freeShippingFromTier, false);
  assert.equal(q30.shipping, 99);
  assert.equal(q30.loyalty.pointsEarned, 60); // 600 * 0.1

  // 60d -> Sølv (free_shipping when subtotal >= 499)
  const q60Below = calculateQuote({
    items: [{ id: 'p1', qty: 2 }], // 400 NOK < 499
    productsById,
    siteConfig,
    loyaltyConfig,
    userProfile: { uid: 'u2', points: 0, streakCount: 60, isSubscribed: false },
  });
  assert.equal(q60Below.loyalty.tier.id, 'solv');
  assert.equal(q60Below.loyalty.freeShippingFromTier, false);
  assert.equal(q60Below.shipping, 99);

  const q60Above = calculateQuote({
    items: [{ id: 'p1', qty: 3 }], // 600 NOK >= 499
    productsById,
    siteConfig,
    loyaltyConfig,
    userProfile: { uid: 'u2', points: 0, streakCount: 60, isSubscribed: false },
  });
  assert.equal(q60Above.loyalty.tier.id, 'solv');
  assert.equal(q60Above.loyalty.freeShippingFromTier, true);
  assert.equal(q60Above.shipping, 0);
  assert.equal(q60Above.total, 600);

  // 100d -> Gull VIP (10% off when subtotal >= 499)
  const q100 = calculateQuote({
    items: [{ id: 'p1', qty: 3 }], // 600 NOK -> 10% = 60 NOK off
    productsById,
    siteConfig,
    loyaltyConfig,
    userProfile: { uid: 'u3', points: 0, streakCount: 100, isSubscribed: false },
  });
  assert.equal(q100.loyalty.tier.id, 'gull');
  assert.equal(q100.loyalty.tierSavings, 60);
  assert.equal(q100.discountTotal, 60);
  assert.equal(q100.total, 639); // 600 - 60 + 99 shipping
  assert.equal(q100.loyalty.pointsEarned, 54); // 540 * 0.1

  // 200d -> Diamant (free_gift when subtotal >= 799)
  const q200 = calculateQuote({
    items: [{ id: 'p1', qty: 4 }], // 800 NOK >= 799
    productsById,
    siteConfig,
    loyaltyConfig,
    userProfile: { uid: 'u4', points: 0, streakCount: 200, isSubscribed: false },
  });
  assert.equal(q200.loyalty.tier.id, 'diamant');
  assert.equal(q200.loyalty.freeGiftFromTier, true);
  assert.equal(q200.loyalty.tierSavings, 0);
});

test('Loyalty: maxDiscountPctOfCart caps combined tier + points and Stripe øre line items sum exactly', () => {
  const productsById = new Map([
    ['p1', { id: 'p1', title: 'A', price: 333, active: true, inventory: 10 }],
    ['p2', { id: 'p2', title: 'B', price: 334, active: true, inventory: 10 }],
    ['p3', { id: 'p3', title: 'C', price: 333, active: true, inventory: 10 }],
  ]);
  // Subtotal = 1000 NOK (100000 øre). maxDiscountPctOfCart = 15% => 150 NOK cap.
  // Gull VIP (100d) takes 10% = 100 NOK. Remaining loyalty cap = 50 NOK = 500 points (at 0.1 kr/pt).
  const q = calculateQuote({
    items: [{ id: 'p1', qty: 1 }, { id: 'p2', qty: 1 }, { id: 'p3', qty: 1 }],
    productsById,
    siteConfig: { shippingFee: 99, freeShippingThreshold: 1500 },
    loyaltyConfig: { ...DEFAULT_LOYALTY_CONFIG, enabled: true, maxDiscountPctOfCart: 15 },
    userProfile: { uid: 'u_vip', points: 2000, streakCount: 100, isSubscribed: true },
    usePoints: 2000,
  });

  assert.equal(q.loyalty.tier.id, 'gull');
  assert.equal(q.loyalty.tierSavings, 100);
  assert.equal(q.loyalty.pointsSavings, 50);
  assert.equal(q.loyalty.pointsApplied, 500); // back-calculated, never over-deducts
  assert.equal(q.discountTotal, 150);
  assert.equal(q.total, 949); // 1000 - 150 + 99 shipping
  // Subscriber multiplier (2x) on final paid product subtotal 850 NOK -> floor(850 * 0.1 * 2) = 170
  assert.equal(q.loyalty.pointsEarned, 170);

  // Verify Stripe line items sum to exact øre total (94900 øre)
  const stripeItems = buildStripeLineItems(q._detailedLines, q._totalsOre.shippingOre, q._totalsOre.totalOre);
  const stripeSum = stripeItems.reduce((s, li) => s + li.price_data.unit_amount * li.quantity, 0);
  assert.equal(stripeSum, 94900);
});

test('Loyalty: minOrderForRedeem and minRedeemPoints guard points redemption', () => {
  const cfg = { ...DEFAULT_LOYALTY_CONFIG, enabled: true, minOrderForRedeem: 599, minRedeemPoints: 250 };

  // Subtotal 500 NOK < 599 NOK -> blockedReason: 'min_order'
  const rMinOrder = evaluateLoyalty({
    loyaltyConfig: cfg,
    userProfile: { uid: 'u1', points: 1000, streakCount: 10, isSubscribed: false },
    subtotalOre: toOre(500),
    existingDiscountOre: 0,
    shippingOre: toOre(99),
    usePoints: 500,
  });
  assert.equal(rMinOrder.blockedReason, 'min_order');
  assert.equal(rMinOrder.pointsApplied, 0);
  assert.equal(rMinOrder.pointsSavings, 0);
  assert.equal(rMinOrder.pointsEarned, 50);

  // Subtotal 700 NOK >= 599, but pointsBalance 200 < 250 -> blockedReason: 'min_points'
  const rMinPoints = evaluateLoyalty({
    loyaltyConfig: cfg,
    userProfile: { uid: 'u1', points: 200, streakCount: 10, isSubscribed: false },
    subtotalOre: toOre(700),
    existingDiscountOre: 0,
    shippingOre: toOre(99),
    usePoints: 200,
  });
  assert.equal(rMinPoints.blockedReason, 'min_points');
  assert.equal(rMinPoints.pointsApplied, 0);
  assert.equal(rMinPoints.pointsSavings, 0);
  assert.equal(rMinPoints.pointsEarned, 70);
});

test('Loyalty: stackWithPromotions=false blocks loyalty discount when promo active but still earns points', () => {
  const productsById = new Map([
    ['p1', { id: 'p1', title: 'Spray', price: 800, category: 'Bad', active: true, inventory: 10 }],
  ]);
  const discounts = [
    { id: 'auto1', title: 'Happy Hour 10%', kind: 'automatic', type: 'percent', value: 10, active: true },
  ];
  const userProfile = { uid: 'u1', points: 1000, streakCount: 100, isSubscribed: false };

  // stackWithPromotions: false -> cannot_stack, promo 80 NOK applies, loyalty discount = 0, pointsEarned = 72
  const qBlocked = calculateQuote({
    items: [{ id: 'p1', qty: 1 }],
    productsById,
    discounts,
    siteConfig: { shippingFee: 0, freeShippingThreshold: 0 },
    loyaltyConfig: { ...DEFAULT_LOYALTY_CONFIG, enabled: true, stackWithPromotions: false },
    userProfile,
    usePoints: 500,
  });
  assert.equal(qBlocked.loyalty.blockedReason, 'cannot_stack');
  assert.equal(qBlocked.loyalty.tierSavings, 0);
  assert.equal(qBlocked.loyalty.pointsApplied, 0);
  assert.equal(qBlocked.loyalty.pointsSavings, 0);
  assert.equal(qBlocked.loyalty.pointsEarned, 72); // (800 - 80) * 0.1 = 72
  assert.equal(qBlocked.discountTotal, 80);
  assert.equal(qBlocked.total, 720);

  // stackWithPromotions: true -> promo 80 NOK + Gull 10% (80 NOK) + points capped at 15% of 800 (120 NOK -> 40 NOK points = 400 pts)
  const qStacked = calculateQuote({
    items: [{ id: 'p1', qty: 1 }],
    productsById,
    discounts,
    siteConfig: { shippingFee: 0, freeShippingThreshold: 0 },
    loyaltyConfig: { ...DEFAULT_LOYALTY_CONFIG, enabled: true, stackWithPromotions: true },
    userProfile,
    usePoints: 500,
  });
  assert.equal(qStacked.loyalty.blockedReason, null);
  assert.equal(qStacked.loyalty.tierSavings, 80);
  assert.equal(qStacked.loyalty.pointsSavings, 40);
  assert.equal(qStacked.loyalty.pointsApplied, 400);
  assert.equal(qStacked.discountTotal, 200);
  assert.equal(qStacked.total, 600);
});

test('Loyalty: requireActiveSubscription blocks non-subscribers and rewards subscribers', () => {
  const cfg = { ...DEFAULT_LOYALTY_CONFIG, enabled: true, requireActiveSubscription: true, subscriberPointsMultiplier: 2 };

  const nonSub = evaluateLoyalty({
    loyaltyConfig: cfg,
    userProfile: { uid: 'u1', points: 500, streakCount: 100, isSubscribed: false },
    subtotalOre: toOre(800),
    existingDiscountOre: 0,
    shippingOre: toOre(99),
    usePoints: 300,
  });
  assert.equal(nonSub.blockedReason, 'subscription_required');
  assert.equal(nonSub.tierSavings, 0);
  assert.equal(nonSub.pointsApplied, 0);
  assert.equal(nonSub.pointsSavings, 0);
  assert.equal(nonSub.pointsEarned, 0);

  const sub = evaluateLoyalty({
    loyaltyConfig: cfg,
    userProfile: { uid: 'u2', points: 500, streakCount: 100, isSubscribed: true },
    subtotalOre: toOre(800),
    existingDiscountOre: 0,
    shippingOre: toOre(99),
    usePoints: 300,
  });
  assert.equal(sub.blockedReason, null);
  assert.equal(sub.tierSavings, 80);
  assert.equal(sub.pointsApplied, 300);
  assert.equal(sub.pointsSavings, 30);
  // Final paid = 800 - 80 - 30 = 690 NOK -> floor(690 * 0.1 * 2) = 138
  assert.equal(sub.pointsEarned, 138);
});

test('Loyalty: atomic point deduction & earning on bank transfer checkout + 409 insufficient_points', async () => {
  const store = makeMemoryStore({
    products: [{ id: 'p1', title: 'Stor pakke', price: 800, category: 'Bad', active: true, inventory: 10 }],
    siteConfig: { shippingFee: 0, freeShippingThreshold: 0, bankAccount: '1234.56.78901' },
    loyaltyConfig: { ...DEFAULT_LOYALTY_CONFIG, enabled: true },
    users: [{ uid: 'user_1', points: 600, streakCount: 10, isSubscribed: false }],
  });
  const svc = createShopService({ store, now: () => new Date('2026-05-01T12:00:00Z') });
  const customer = { name: 'Kari', email: 'kari@example.no', address: 'Oslo 1' };

  // Redeem 500 points (50 NOK off 800 -> 750 NOK paid -> 75 pts earned). New balance: 600 - 500 + 75 = 175
  const res = await svc.checkout(
    { items: [{ id: 'p1', qty: 1 }], customer, paymentMethod: 'bank_transfer', usePoints: 500 },
    { uid: 'user_1' }
  );
  assert.equal(res.total, 750);
  const order = store.orders.get(res.orderId);
  assert.deepEqual(order.loyalty, {
    uid: 'user_1',
    pointsUsed: 500,
    pointsSavings: 50,
    tierId: null,
    tierName: null,
    tierSavings: 0,
    freeGift: false,
    pointsEarned: 75,
  });
  assert.equal(store.users.get('user_1').points, 175);

  // Race condition: simulate user spending points right before transaction writes -> 409 insufficient_points
  store.users.get('user_1').points = 500;
  const origCreate = store.createBankTransferOrder.bind(store);
  store.createBankTransferOrder = async (args) => {
    store.users.get('user_1').points = 100; // drained concurrently!
    return origCreate(args);
  };
  await assert.rejects(
    () => svc.checkout({ items: [{ id: 'p1', qty: 1 }], customer, paymentMethod: 'bank_transfer', usePoints: 400 }, { uid: 'user_1' }),
    (err) => err instanceof ShopError && err.status === 409 && err.code === 'insufficient_points'
  );
});

test('Loyalty: Stripe checkout + idempotent webhook deducts used points and awards earned points once', async () => {
  const store = makeMemoryStore({
    products: [{ id: 'p1', title: 'Stor pakke', price: 800, category: 'Bad', active: true, inventory: 10 }],
    siteConfig: { shippingFee: 0, freeShippingThreshold: 0 },
    privateConfig: { stripeSecretKey: 'sk_test_123', stripeWebhookSecret: 'whsec_123' },
    loyaltyConfig: { ...DEFAULT_LOYALTY_CONFIG, enabled: true },
    users: [{ uid: 'user_stripe', points: 600, streakCount: 100, isSubscribed: false }],
  });

  let nextEvent;
  const svc = createShopService({
    store,
    now: () => new Date('2026-05-01T12:00:00Z'),
    stripeFactory: () => ({
      checkout: {
        sessions: {
          async create() {
            return { id: 'cs_loyalty', url: 'https://checkout.stripe.com/pay/cs_loyalty' };
          },
        },
      },
      webhooks: {
        constructEvent: () => nextEvent,
      },
    }),
  });

  const customer = { name: 'Ola', email: 'ola@example.no', address: 'Oslo 2' };
  // Subtotal 800. Max loyalty 15% = 120. Gull 10% = 80. Remaining cap = 40 = 400 pts.
  // Total = 800 - 120 = 680 NOK. Earned = floor(680 * 0.1) = 68 pts.
  const checkoutRes = await svc.checkout(
    { items: [{ id: 'p1', qty: 1 }], customer, paymentMethod: 'stripe', usePoints: 600 },
    { uid: 'user_stripe' }
  );
  assert.equal(checkoutRes.total, 680);
  // Points NOT deducted until Stripe webhook confirms payment
  assert.equal(store.users.get('user_stripe').points, 600);

  nextEvent = {
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_loyalty', payment_intent: 'pi_loy', amount_total: 68000, metadata: { orderId: checkoutRes.orderId } } },
  };
  await svc.stripeWebhook({ rawBody: Buffer.from('{}'), signature: 'valid_sig' });
  // 600 - 400 + 68 = 268
  assert.equal(store.users.get('user_stripe').points, 268);

  // Duplicate webhook delivery -> MUST NOT double-deduct or double-award!
  await svc.stripeWebhook({ rawBody: Buffer.from('{}'), signature: 'valid_sig' });
  assert.equal(store.users.get('user_stripe').points, 268);
});
