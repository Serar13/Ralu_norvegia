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

export async function recordShopEvent(type, data = {}) {
  try {
    await addDoc(collection(db, 'shopEvents'), {
      type,
      data,
      source: 'site',
      createdAt: serverTimestamp(),
    });
  } catch {
    // Metrics are useful but should never block shopping.
  }
}
