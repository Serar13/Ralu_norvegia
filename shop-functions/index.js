'use strict';

const functions = require('firebase-functions/v1');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const Stripe = require('stripe');
const { createShopService, ShopError, originAllowed, toOre } = require('./core');
const { normalizeLoyaltyConfig } = require('./pricing');

initializeApp();

const db = () => getFirestore();
const serverTs = () => FieldValue.serverTimestamp();
const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

const store = {
  newOrderId() {
    return db().collection('shopOrders').doc().id;
  },

  async listProducts() {
    return rows(await db().collection('shopProducts').get());
  },

  async listDiscounts() {
    return rows(await db().collection('discounts').get());
  },

  async getSiteConfig() {
    const snap = await db().collection('settings').doc('siteConfig').get();
    return snap.exists ? snap.data() : {};
  },

  async getPrivateConfig() {
    const snap = await db().collection('settings').doc('privateConfig').get();
    return snap.exists ? snap.data() : {};
  },

  async getLoyaltyConfig() {
    const snap = await db().collection('settings').doc('loyaltyConfig').get();
    return normalizeLoyaltyConfig(snap.exists ? snap.data() : null);
  },

  async getUserProfile(uid) {
    if (!uid) return null;
    const snap = await db().collection('users').doc(uid).get();
    if (!snap.exists) {
      return { uid, points: 0, streakCount: 0, isSubscribed: false };
    }
    const data = snap.data() || {};
    return {
      uid,
      points: Number(data.points || 0),
      streakCount: Number(data.streakCount || 0),
      isSubscribed: Boolean(data.isSubscribed || data.subscriptionStatus === 'active'),
    };
  },

  async createOrder(orderId, orderDoc) {
    const ref = db().collection('shopOrders').doc(orderId);
    await ref.set({
      ...orderDoc,
      createdAt: serverTs(),
      updatedAt: serverTs(),
    });
  },

  async createBankTransferOrder({ orderId, orderDoc, items, discountIds, loyalty = null }) {
    const firestore = db();
    await firestore.runTransaction(async (tx) => {
      const productRefs = items.map((it) => firestore.collection('shopProducts').doc(it.productId));
      const uniqueDiscountIds = [...new Set(discountIds.filter(Boolean))];
      const discountRefs = uniqueDiscountIds.map((id) => firestore.collection('discounts').doc(id));

      const hasLoyaltyUpdate =
        loyalty &&
        loyalty.uid &&
        (Number(loyalty.pointsUsed || 0) > 0 || Number(loyalty.pointsEarned || 0) > 0);
      const userRef = hasLoyaltyUpdate ? firestore.collection('users').doc(loyalty.uid) : null;

      const [productSnaps, discountSnaps, userSnap] = await Promise.all([
        Promise.all(productRefs.map((ref) => tx.get(ref))),
        Promise.all(discountRefs.map((ref) => tx.get(ref))),
        userRef ? tx.get(userRef) : Promise.resolve(null),
      ]);

      // Verify stock inside transaction
      for (let i = 0; i < items.length; i += 1) {
        const snap = productSnaps[i];
        if (!snap.exists || snap.data().active === false) {
          throw new ShopError('product_unavailable', 400, { productId: items[i].productId });
        }
        const currentStock = Number(snap.data().inventory ?? 0);
        if (!Number.isFinite(currentStock) || currentStock < items[i].qty) {
          throw new ShopError('insufficient_stock', 409, { productId: items[i].productId });
        }
      }

      // Verify user points inside transaction
      let nextUserPoints = null;
      if (hasLoyaltyUpdate) {
        const currentPoints = userSnap && userSnap.exists ? Number(userSnap.data().points || 0) : 0;
        const pointsUsed = Number(loyalty.pointsUsed || 0);
        const pointsEarned = Number(loyalty.pointsEarned || 0);
        if (pointsUsed > 0 && currentPoints < pointsUsed) {
          throw new ShopError('insufficient_points', 409);
        }
        nextUserPoints = Math.max(0, currentPoints - pointsUsed) + pointsEarned;
      }

      // All reads done — now perform writes
      const orderRef = firestore.collection('shopOrders').doc(orderId);
      tx.set(orderRef, {
        ...orderDoc,
        createdAt: serverTs(),
        updatedAt: serverTs(),
      });

      for (let i = 0; i < items.length; i += 1) {
        const currentStock = Number(productSnaps[i].data().inventory ?? 0);
        const nextStock = Math.max(0, currentStock - items[i].qty);
        tx.update(productRefs[i], { inventory: nextStock, updatedAt: serverTs() });
      }

      for (let i = 0; i < discountRefs.length; i += 1) {
        if (!discountSnaps[i].exists) continue;
        const currentUsed = Number(discountSnaps[i].data().usedCount ?? 0);
        tx.update(discountRefs[i], { usedCount: currentUsed + 1, updatedAt: serverTs() });
      }

      if (userRef && nextUserPoints !== null) {
        tx.set(userRef, { points: nextUserPoints, updatedAt: serverTs() }, { merge: true });
      }
    });
  },

  async markOrderPaid({ orderId, paymentIntentId, amountTotalOre, nowMs }) {
    const firestore = db();
    return firestore.runTransaction(async (tx) => {
      const orderRef = firestore.collection('shopOrders').doc(orderId);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) return { updated: false };

      const order = orderSnap.data();
      if (order.customer?.paymentStatus === 'paid') {
        return { updated: false, alreadyPaid: true };
      }

      const items = Array.isArray(order.items) ? order.items : [];
      const discounts = Array.isArray(order.discounts) ? order.discounts : [];
      const uniqueDiscountIds = [...new Set(discounts.map((d) => d.id).filter(Boolean))];

      const productRefs = items
        .map((it) => it.productId || it.id)
        .filter(Boolean)
        .map((id) => firestore.collection('shopProducts').doc(id));
      const discountRefs = uniqueDiscountIds.map((id) => firestore.collection('discounts').doc(id));

      const loyalty = order.loyalty && typeof order.loyalty === 'object' ? order.loyalty : null;
      const hasLoyaltyUpdate =
        loyalty &&
        loyalty.uid &&
        (Number(loyalty.pointsUsed || 0) > 0 || Number(loyalty.pointsEarned || 0) > 0);
      const userRef = hasLoyaltyUpdate ? firestore.collection('users').doc(loyalty.uid) : null;

      const [productSnaps, discountSnaps, userSnap] = await Promise.all([
        Promise.all(productRefs.map((ref) => tx.get(ref))),
        Promise.all(discountRefs.map((ref) => tx.get(ref))),
        userRef ? tx.get(userRef) : Promise.resolve(null),
      ]);

      const expectedOre = toOre(order.total || 0);
      const needsReview = typeof amountTotalOre === 'number' && amountTotalOre !== expectedOre;
      const existingTimeline = Array.isArray(order.timeline) ? order.timeline : [];
      const timelineEntry = {
        at: nowMs,
        type: 'paid',
        text: needsReview
          ? 'Betaling mottatt via Stripe (beløpsavvik — krever gjennomgang)'
          : 'Betaling bekreftet via Stripe',
      };

      const updatePayload = {
        'customer.paymentStatus': 'paid',
        'customer.paymentReference': paymentIntentId,
        status: 'processing',
        paidAt: serverTs(),
        updatedAt: serverTs(),
        timeline: [...existingTimeline, timelineEntry],
      };
      if (needsReview) {
        updatePayload.needsReview = true;
      }

      tx.update(orderRef, updatePayload);

      // Decrement inventory (floor 0)
      const qtyByProductId = new Map();
      for (const it of items) {
        const pid = it.productId || it.id;
        if (pid) qtyByProductId.set(pid, (qtyByProductId.get(pid) || 0) + Number(it.qty || 0));
      }
      const decremented = new Set();
      for (let i = 0; i < productRefs.length; i += 1) {
        const pid = productRefs[i].id;
        if (decremented.has(pid) || !productSnaps[i].exists) continue;
        decremented.add(pid);
        const currentStock = Number(productSnaps[i].data().inventory ?? 0);
        const nextStock = Math.max(0, currentStock - (qtyByProductId.get(pid) || 0));
        tx.update(productRefs[i], { inventory: nextStock, updatedAt: serverTs() });
      }

      // Increment discount usedCount
      for (let i = 0; i < discountRefs.length; i += 1) {
        if (!discountSnaps[i].exists) continue;
        const currentUsed = Number(discountSnaps[i].data().usedCount ?? 0);
        tx.update(discountRefs[i], { usedCount: currentUsed + 1, updatedAt: serverTs() });
      }

      // Idempotently update loyalty points
      if (userRef) {
        const currentPoints = userSnap && userSnap.exists ? Number(userSnap.data().points || 0) : 0;
        const pointsUsed = Number(loyalty.pointsUsed || 0);
        const pointsEarned = Number(loyalty.pointsEarned || 0);
        const nextPoints = Math.max(0, currentPoints - pointsUsed) + pointsEarned;
        tx.set(userRef, { points: nextPoints, updatedAt: serverTs() }, { merge: true });
      }

      return { updated: true, needsReview, total: Number(order.total || 0) };
    });
  },

  async markOrderExpired({ orderId, nowMs }) {
    const firestore = db();
    await firestore.runTransaction(async (tx) => {
      const orderRef = firestore.collection('shopOrders').doc(orderId);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) return;

      const order = orderSnap.data();
      if (order.customer?.paymentStatus === 'paid' || order.customer?.paymentStatus === 'expired') {
        return;
      }

      const existingTimeline = Array.isArray(order.timeline) ? order.timeline : [];
      tx.update(orderRef, {
        status: 'cancelled',
        'customer.paymentStatus': 'expired',
        updatedAt: serverTs(),
        timeline: [...existingTimeline, { at: nowMs, type: 'expired', text: 'Betalingsøkt utløpt' }],
      });
    });
  },

  async addEvent(eventDoc) {
    await db().collection('shopEvents').add({
      ...eventDoc,
      createdAt: serverTs(),
    });
  },
};

const service = createShopService({
  store,
  stripeFactory: (secretKey) => new Stripe(secretKey),
});

async function extractVerifiedUid(req) {
  const authHeader = req.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) return null;
  try {
    const decoded = await getAuth().verifyIdToken(match[1].trim());
    return decoded && decoded.uid ? decoded.uid : null;
  } catch {
    return null;
  }
}

async function handler(req, res) {
  res.set('Cache-Control', 'no-store').set('X-Content-Type-Options', 'nosniff');
  const path = (req.path || '/').replace(/\/$/, '') || '/';

  // Webhook is called server-to-server by Stripe (no CORS origin required)
  if (req.method === 'POST' && path === '/stripe-webhook') {
    try {
      const signature = req.get('stripe-signature') || '';
      const result = await service.stripeWebhook({ rawBody: req.rawBody, signature });
      return res.status(200).json(result);
    } catch (error) {
      if (error instanceof ShopError) {
        return res.status(error.status).json({ error: error.code, ...error.extra });
      }
      functions.logger.error('Stripe webhook failed', { code: error.code || 'internal' });
      return res.status(400).json({ error: 'webhook_error' });
    }
  }

  const origin = req.get('origin');
  if (origin && !originAllowed(origin)) {
    return res.status(403).json({ error: 'origin_denied' });
  }
  if (origin) {
    res.set('Access-Control-Allow-Origin', origin).set('Vary', 'Origin');
  }
  res
    .set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    .set('Access-Control-Allow-Headers', 'Authorization, Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  try {
    if (req.method === 'POST' && !req.is('application/json')) {
      throw new ShopError('json_required', 415);
    }
    if (Number(req.get('content-length')) > 100000) {
      throw new ShopError('request_too_large', 413);
    }

    if (req.method === 'GET' && path === '/promotions') {
      return res.status(200).json(await service.getPromotions());
    }
    if (req.method === 'POST' && path === '/quote') {
      const uid = await extractVerifiedUid(req);
      return res.status(200).json(await service.quote(req.body || {}, { uid }));
    }
    if (req.method === 'POST' && path === '/checkout') {
      const uid = await extractVerifiedUid(req);
      return res.status(200).json(await service.checkout(req.body || {}, { uid }));
    }

    throw new ShopError('not_found', 404);
  } catch (error) {
    if (error instanceof ShopError) {
      return res.status(error.status).json({ error: error.code, ...error.extra });
    }
    functions.logger.error('Shop API operation failed', {
      errCode: error.code || 'internal',
      errMsg: String(error.message || error),
      stack: error.stack,
    });
    return res.status(500).json({ error: 'internal_error' });
  }
}

exports.shopApi = functions
  .region('europe-west1')
  .runWith({ timeoutSeconds: 60, memory: '256MB', maxInstances: 10 })
  .https.onRequest(handler);
