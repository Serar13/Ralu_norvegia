import {
  addDoc,
  collection,
  getDocs,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import { DEFAULT_SHOP_PRODUCTS } from '../../../shared/shopCatalog.js';

const defaultProductById = new Map(DEFAULT_SHOP_PRODUCTS.map((product) => [product.id, product]));

function formatKr(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '';
  return `${number.toLocaleString('nb-NO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} kr`;
}

function asArray(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (typeof value === 'string') {
    return value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  }
  return [];
}

function normaliseProduct(docSnap) {
  const data = docSnap.data();
  const price = Number(data.price ?? 0);
  const compareAt = Number(data.compareAt ?? 0);
  const fallback = defaultProductById.get(docSnap.id);
  const image = String(data.image ?? '');

  return {
    id: docSnap.id,
    title: data.title ?? 'Produkt',
    subtitle: data.subtitle ?? '',
    category: data.category ?? 'Andre produkter',
    price: formatKr(price),
    priceValue: price,
    compareAt: compareAt > price ? formatKr(compareAt) : '',
    compareAtValue: compareAt || null,
    badge: data.badge ?? '',
    image: image && !image.startsWith('data:image/svg+xml') ? image : fallback?.image ?? '',
    href: data.href ?? `#${docSnap.id}`,
    description: data.description ?? '',
    details: asArray(data.details),
    options: asArray(data.options),
    sku: data.sku ?? '',
    inventory: Number(data.inventory ?? 0),
    active: data.active !== false,
    featured: data.featured === true,
    order: Number(data.order ?? 999),
  };
}

export async function listShopProducts() {
  const snap = await getDocs(collection(db, 'shopProducts'));
  return snap.docs
    .map(normaliseProduct)
    .filter((product) => product.active)
    .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'nb-NO'));
}

export async function createShopOrder({ customer, items, total }) {
  const payload = {
    customer: {
      name: customer.name.trim(),
      email: customer.email.trim(),
      phone: customer.phone.trim(),
      address: customer.address.trim(),
      note: customer.note.trim(),
      paymentMethod: customer.paymentMethod || 'manual',
      paymentStatus: customer.paymentStatus || 'pending_payment',
      paymentReference: customer.paymentReference || '',
    },
    items: items.map((item) => ({
      productId: item.id,
      title: item.title,
      price: Number(item.priceValue ?? 0),
      qty: Number(item.qty ?? 1),
      lineTotal: Number(item.priceValue ?? 0) * Number(item.qty ?? 1),
      image: item.image ?? '',
      sku: item.sku ?? '',
    })),
    total: Number(total ?? 0),
    currency: 'NOK',
    status: 'new',
    source: 'site',
    createdAt: serverTimestamp(),
  };

  const ref = await addDoc(collection(db, 'shopOrders'), payload);
  return ref.id;
}

const SESSION_ID_KEY = 'vmm_shop_sid';
const TRAFFIC_SOURCE_KEY = 'vmm_shop_source';

function getSessionId() {
  try {
    let sid = window.sessionStorage.getItem(SESSION_ID_KEY);
    if (!sid) {
      sid =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      window.sessionStorage.setItem(SESSION_ID_KEY, sid);
    }
    return sid;
  } catch {
    return `s_${Date.now().toString(36)}`;
  }
}

function classifyTrafficSource(raw) {
  const value = String(raw || '').toLowerCase();
  if (!value) return 'direct';
  if (value.includes('instagram') || value === 'ig' || value.includes('l.instagram')) return 'instagram';
  if (value.includes('facebook') || value === 'fb' || value.includes('fbclid') || value.includes('m.facebook')) return 'facebook';
  if (value.includes('google') || value.includes('gclid')) return 'google';
  return 'other';
}

function getTrafficSource() {
  try {
    const params = new URLSearchParams(window.location.search);
    const utmSource = params.get('utm_source');
    if (utmSource) {
      const classified = classifyTrafficSource(utmSource);
      window.sessionStorage.setItem(TRAFFIC_SOURCE_KEY, classified);
      return classified;
    }
    if (params.has('fbclid')) {
      window.sessionStorage.setItem(TRAFFIC_SOURCE_KEY, 'facebook');
      return 'facebook';
    }
    if (params.has('gclid')) {
      window.sessionStorage.setItem(TRAFFIC_SOURCE_KEY, 'google');
      return 'google';
    }

    const cached = window.sessionStorage.getItem(TRAFFIC_SOURCE_KEY);
    if (cached) return cached;

    const referrer = document.referrer || '';
    let detected = 'direct';
    if (referrer) {
      try {
        const refHost = new URL(referrer).hostname;
        if (refHost && refHost !== window.location.hostname) {
          detected = classifyTrafficSource(refHost);
        }
      } catch {
        detected = 'other';
      }
    }
    window.sessionStorage.setItem(TRAFFIC_SOURCE_KEY, detected);
    return detected;
  } catch {
    return 'direct';
  }
}

function getDeviceType() {
  try {
    if (window.innerWidth <= 768) return 'mobile';
    if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')) return 'mobile';
    return 'desktop';
  } catch {
    return 'desktop';
  }
}

export async function recordShopEvent(type, data = {}) {
  try {
    const sid = getSessionId();
    const trafficSource = getTrafficSource();
    const device = getDeviceType();

    await addDoc(collection(db, 'shopEvents'), {
      type,
      data: {
        ...data,
        sid,
        source: trafficSource,
        device,
      },
      source: 'site',
      createdAt: serverTimestamp(),
    });
  } catch {
    // Metrics are useful but should never block shopping.
  }
}
