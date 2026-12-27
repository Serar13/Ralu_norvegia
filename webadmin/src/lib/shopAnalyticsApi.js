// -----------------------------------------------------------------------------
// Firestore queries and mutations for Shop Analytics, Customers, and Orders.
// Does NOT modify webadmin/src/lib/api.js.
// -----------------------------------------------------------------------------

import {
  arrayUnion,
  collection,
  doc,
  getDocs,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import { listShopProducts, toMillis } from './api.js';
import { ORDER_STATUSES } from './constants.js';

export const CARRIERS = ['Posten', 'Bring', 'PostNord', 'Helthjem'];

export function normaliseRichOrder(id, data = {}) {
  const items = Array.isArray(data.items)
    ? data.items.map((item) => {
        const price = Number(item.price ?? 0);
        const qty = Number(item.qty ?? 0);
        const lineTotal = Number(item.lineTotal ?? price * qty);
        return {
          productId: item.productId ?? '',
          title: item.title ?? '',
          price,
          originalPrice: item.originalPrice != null ? Number(item.originalPrice) : null,
          qty,
          lineTotal,
          image: item.image ?? '',
          sku: item.sku ?? '',
          category: item.category ?? '',
        };
      })
    : [];

  const computedSubtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const subtotal = data.subtotal != null ? Number(data.subtotal) : computedSubtotal;
  const discounts = Array.isArray(data.discounts)
    ? data.discounts.map((d) => ({
        id: d.id ?? '',
        title: d.title ?? '',
        code: d.code ?? '',
        type: d.type ?? '',
        amount: Number(d.amount ?? 0),
      }))
    : [];

  const discountFromList = discounts.reduce((sum, d) => sum + d.amount, 0);
  const discountTotal = data.discountTotal != null ? Number(data.discountTotal) : discountFromList;
  const shipping = data.shipping != null ? Number(data.shipping) : 0;
  const total = data.total != null ? Number(data.total) : Math.max(0, subtotal - discountTotal + shipping);
  const status = data.status ?? 'new';
  const customer = data.customer ?? {};
  const paymentMethod = data.paymentMethod ?? customer.paymentMethod ?? '';
  const paymentStatus = data.paymentStatus ?? customer.paymentStatus ?? '';
  const paymentReference = data.paymentReference ?? customer.paymentReference ?? '';

  const timeline = Array.isArray(data.timeline)
    ? data.timeline
        .map((entry) => ({
          at: entry.at ?? null,
          atMillis: toMillis(entry.at),
          type: entry.type ?? 'info',
          text: entry.text ?? '',
        }))
        .sort((a, b) => (b.atMillis ?? 0) - (a.atMillis ?? 0))
    : [];

  return {
    id,
    customer,
    items,
    subtotal,
    discountTotal,
    discounts,
    discountCode: data.discountCode ?? discounts.find((d) => d.code)?.code ?? '',
    shipping,
    total,
    currency: data.currency ?? 'NOK',
    status,
    statusLabel: ORDER_STATUSES.find((s) => s.value === status)?.label ?? status,
    paymentMethod,
    paymentStatus,
    paymentReference,
    paidAtMillis: toMillis(data.paidAt),
    trackingNumber: data.trackingNumber ?? '',
    carrier: data.carrier ?? '',
    internalNote: data.internalNote ?? '',
    needsReview: Boolean(data.needsReview),
    timeline,
    source: data.source ?? 'site',
    createdAtMillis: toMillis(data.createdAt),
    updatedAtMillis: toMillis(data.updatedAt),
    raw: data,
  };
}

export async function listRichShopOrders() {
  const snap = await getDocs(collection(db, 'shopOrders'));
  return snap.docs
    .map((d) => normaliseRichOrder(d.id, d.data()))
    .sort((a, b) => (b.createdAtMillis ?? 0) - (a.createdAtMillis ?? 0));
}

export async function listRichShopEvents() {
  const snap = await getDocs(collection(db, 'shopEvents'));
  return snap.docs
    .map((d) => {
      const data = d.data() ?? {};
      return {
        id: d.id,
        type: data.type ?? '',
        data: data.data ?? {},
        source: data.source ?? '',
        createdAtMillis: toMillis(data.createdAt),
      };
    })
    .sort((a, b) => (b.createdAtMillis ?? 0) - (a.createdAtMillis ?? 0));
}

export async function fetchShopAnalyticsData() {
  const [products, orders, events] = await Promise.all([
    listShopProducts(),
    listRichShopOrders(),
    listRichShopEvents().catch(() => []),
  ]);
  return { products, orders, events };
}

/**
 * Updates fields on a shopOrder document, sets updatedAt, and optionally
 * appends a timeline entry using Firestore arrayUnion.
 */
export async function updateShopOrder(id, patch = {}, timelineEntry = null) {
  const ref = doc(db, 'shopOrders', id);
  const payload = {
    ...patch,
    updatedAt: serverTimestamp(),
  };

  if (timelineEntry && timelineEntry.text) {
    payload.timeline = arrayUnion({
      at: new Date().toISOString(),
      type: timelineEntry.type ?? 'update',
      text: timelineEntry.text,
    });
  }

  await updateDoc(ref, payload);
}

export async function bulkUpdateShopOrderStatus(ids, status, timelineText) {
  if (!ids.length) return;
  const batch = writeBatch(db);
  const nowIso = new Date().toISOString();
  ids.forEach((id) => {
    const payload = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (timelineText) {
      payload.timeline = arrayUnion({
        at: nowIso,
        type: 'status',
        text: timelineText,
      });
    }
    batch.update(doc(db, 'shopOrders', id), payload);
  });
  await batch.commit();
}
