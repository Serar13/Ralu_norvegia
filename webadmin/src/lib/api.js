// -----------------------------------------------------------------------------
// Firestore data access layer for the admin dashboard.
// -----------------------------------------------------------------------------
// All reads/writes against the `ralunorvegia` project live here so the pages
// stay declarative. Functions are intentionally tolerant of the two shapes the
// app has used for room tasks: an array of task strings, or a map { task: bool }.

import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import {
  DAY_KEYS,
  DEFAULT_ROOMS,
  DEFAULT_SHOP_PRODUCTS,
  ORDER_STATUSES,
  WEEK_KEYS,
} from './constants.js';
import { DEFAULT_SITE_CONFIG } from '../../../shared/siteConfig.js';

const defaultShopProductById = new Map(DEFAULT_SHOP_PRODUCTS.map((product) => [product.id, product]));

/* ----------------------------- helpers ---------------------------------- */

// Normalise a room's task value (array OR { task: bool } map) to string[].
export function toTaskArray(value) {
  if (Array.isArray(value)) return value.filter((t) => typeof t === 'string');
  if (value && typeof value === 'object') return Object.keys(value);
  return [];
}

// Best-effort millisecond timestamp from Firestore Timestamp | number | string.
export function toMillis(value) {
  if (!value) return null;
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value === 'number') return value;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

export function formatCurrency(value) {
  return `${Number(value ?? 0).toLocaleString('nb-NO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} kr`;
}

/* ------------------------------- users ---------------------------------- */

// Load every user profile from `users`. Names in the app are stored under the
// slightly unusual keys "first name" / "last name", so we surface a friendly
// display name while keeping the raw doc available.
export async function listUsers() {
  const snap = await getDocs(collection(db, 'users'));
  return snap.docs.map((d) => {
    const data = d.data();
    const first = data['first name'] ?? data.firstName ?? '';
    const last = data['last name'] ?? data.lastName ?? '';
    const displayName = `${first} ${last}`.trim() || data.name || '—';
    return {
      id: d.id,
      displayName,
      email: data.email ?? '—',
      phone: data['phone number'] ?? data.phoneNumber ?? '',
      role: data.role ?? (data.isAdmin || data.admin ? 'admin' : 'user'),
      points: Number(data.points ?? 0),
      streak: Number(data.streak ?? data.currentStreak ?? data.streakCount ?? 0),
      createdAtMillis: toMillis(data.createdAt),
      raw: data,
    };
  });
}

/* --------------------------- weekly templates --------------------------- */

// Read a single template day: weeklyTasks/{uke}/days/{day}.
// Returns { room: string[] } — one entry per room in the day document.
export async function getTemplateDay(uke, day) {
  const ref = doc(db, 'weeklyTasks', uke, 'days', day);
  const snap = await getDoc(ref);
  if (!snap.exists()) return {};
  const data = snap.data();
  const rooms = {};
  for (const [room, value] of Object.entries(data)) {
    rooms[room] = toTaskArray(value);
  }
  return rooms;
}

// Overwrite a template day with the given { room: string[] } map. Uses setDoc
// without merge so removed rooms/tasks are actually deleted from the document.
export async function saveTemplateDay(uke, day, rooms) {
  const ref = doc(db, 'weeklyTasks', uke, 'days', day);
  // Ensure the parent week doc exists so it shows up in console listings.
  await setDoc(doc(db, 'weeklyTasks', uke), { label: uke }, { merge: true });
  const payload = {};
  for (const [room, tasks] of Object.entries(rooms)) {
    payload[room] = toTaskArray(tasks);
  }
  await setDoc(ref, payload); // full overwrite
}

// Remove a single room field from a template day.
export async function removeTemplateRoom(uke, day, room) {
  const ref = doc(db, 'weeklyTasks', uke, 'days', day);
  await setDoc(ref, { [room]: deleteField() }, { merge: true });
}

// Count total tasks configured for a whole week (across all days) — used for
// the overview cards. Cheap enough for 7 day-docs per week.
export async function getWeekSummary(uke) {
  const daysSnap = await getDocs(collection(db, 'weeklyTasks', uke, 'days'));
  let rooms = new Set();
  let tasks = 0;
  let configuredDays = 0;
  daysSnap.forEach((d) => {
    const data = d.data();
    const keys = Object.keys(data);
    if (keys.length) configuredDays += 1;
    keys.forEach((room) => {
      rooms.add(room);
      tasks += toTaskArray(data[room]).length;
    });
  });
  return { uke, configuredDays, rooms: rooms.size, tasks };
}

/* ------------------------------- rooms ---------------------------------- */

// Room/location templates live in a top-level `rooms` collection. This is a
// dashboard-managed convention (the app currently hardcodes these); seeding
// makes them editable centrally.
export async function listRooms() {
  const snap = await getDocs(collection(db, 'rooms'));
  return snap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: data.name ?? d.id,
        icon: data.icon ?? '🧽',
        order: Number(data.order ?? 99),
        tasks: toTaskArray(data.tasks),
      };
    })
    .sort((a, b) => a.order - b.order);
}

export async function saveRoom(room) {
  const id = room.id || slugify(room.name);
  await setDoc(doc(db, 'rooms', id), {
    name: room.name,
    icon: room.icon ?? '🧽',
    order: Number(room.order ?? 99),
    tasks: toTaskArray(room.tasks),
  });
  return id;
}

export async function deleteRoom(id) {
  await deleteDoc(doc(db, 'rooms', id));
}

// One-click seed of the default Norwegian rooms into the `rooms` collection.
export async function seedDefaultRooms() {
  const batch = writeBatch(db);
  DEFAULT_ROOMS.forEach((r) => {
    batch.set(doc(db, 'rooms', r.id), {
      name: r.name,
      icon: r.icon,
      order: r.order,
      tasks: r.tasks,
    });
  });
  await batch.commit();
}

/* ------------------------------- shop ----------------------------------- */

function toLines(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (typeof value === 'string') {
    return value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  }
  return [];
}

function normaliseProduct(id, data) {
  const fallback = defaultShopProductById.get(id);
  const image = String(data.image ?? '');

  return {
    id,
    title: data.title ?? '',
    subtitle: data.subtitle ?? '',
    category: data.category ?? 'Andre produkter',
    price: Number(data.price ?? 0),
    compareAt: Number(data.compareAt ?? 0),
    badge: data.badge ?? '',
    image: image && !image.startsWith('data:image/svg+xml') ? image : fallback?.image ?? '',
    href: data.href ?? '',
    description: data.description ?? '',
    details: toLines(data.details),
    options: toLines(data.options),
    sku: data.sku ?? '',
    inventory: Number(data.inventory ?? 0),
    active: data.active !== false,
    featured: data.featured === true,
    order: Number(data.order ?? 999),
    createdAtMillis: toMillis(data.createdAt),
    updatedAtMillis: toMillis(data.updatedAt),
  };
}

export async function listShopProducts() {
  const snap = await getDocs(collection(db, 'shopProducts'));
  const products = snap.docs
    .map((d) => normaliseProduct(d.id, d.data()))
    .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'nb-NO'));

  if (products.length > 0) return products;

  return DEFAULT_SHOP_PRODUCTS.map((product) => normaliseProduct(product.id, product));
}

export async function saveShopProduct(product) {
  const id = product.id || slugify(product.title);
  const payload = {
    title: product.title.trim(),
    subtitle: product.subtitle.trim(),
    category: product.category,
    price: Number(product.price ?? 0),
    compareAt: Number(product.compareAt ?? 0),
    badge: product.badge.trim(),
    image: product.image.trim(),
    href: product.href.trim() || `/products/${id}`,
    description: product.description.trim(),
    details: toLines(product.details),
    options: toLines(product.options),
    sku: product.sku.trim(),
    inventory: Number(product.inventory ?? 0),
    active: product.active !== false,
    featured: product.featured === true,
    order: Number(product.order ?? 999),
    updatedAt: serverTimestamp(),
  };

  await setDoc(
    doc(db, 'shopProducts', id),
    product.id ? payload : { ...payload, createdAt: serverTimestamp() },
    { merge: true },
  );
  return id;
}

export async function deleteShopProduct(id) {
  await deleteDoc(doc(db, 'shopProducts', id));
}

export async function seedDefaultShopProducts() {
  const batch = writeBatch(db);
  DEFAULT_SHOP_PRODUCTS.forEach((product) => {
    const { id, ...payload } = product;
    batch.set(
      doc(db, 'shopProducts', id),
      {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  });
  await batch.commit();
}

export async function clearDemoShopProducts() {
  const batch = writeBatch(db);
  DEFAULT_SHOP_PRODUCTS.forEach((product) => {
    batch.delete(doc(db, 'shopProducts', product.id));
  });
  await batch.commit();
}

function buildDemoOrders(products) {
  const [p1, p2, p3, p4, p5] = products;
  const now = Date.now();

  return [
    {
      id: 'demo_order_001',
      customer: {
        name: 'Raluca Demo',
        email: 'demo1@vaskmedmeg.no',
        phone: '45440001',
        address: 'Leirdalen 2B, 4619 Mosby',
        note: 'Ring gjerne for levering etter kl. 16.',
      },
      items: [
        { productId: p1.id, title: p1.title, price: p1.price, qty: 1, lineTotal: p1.price, image: p1.image, sku: p1.sku },
        { productId: p2.id, title: p2.title, price: p2.price, qty: 2, lineTotal: p2.price * 2, image: p2.image, sku: p2.sku },
      ],
      total: p1.price + p2.price * 2,
      status: 'new',
      createdAtMillis: now - 1000 * 60 * 45,
    },
    {
      id: 'demo_order_002',
      customer: {
        name: 'Ingrid Hansen',
        email: 'ingrid.demo@vaskmedmeg.no',
        phone: '45440002',
        address: 'Storgata 18, 4632 Kristiansand',
        note: '',
      },
      items: [
        { productId: p3.id, title: p3.title, price: p3.price, qty: 2, lineTotal: p3.price * 2, image: p3.image, sku: p3.sku },
      ],
      total: p3.price * 2,
      status: 'processing',
      createdAtMillis: now - 1000 * 60 * 60 * 7,
    },
    {
      id: 'demo_order_003',
      customer: {
        name: 'Marius Nilsen',
        email: 'marius.demo@vaskmedmeg.no',
        phone: '45440003',
        address: 'Solsiden 5, 4021 Stavanger',
        note: 'Legg pakken ved dodren hvis ingen svarer.',
      },
      items: [
        { productId: p4.id, title: p4.title, price: p4.price, qty: 3, lineTotal: p4.price * 3, image: p4.image, sku: p4.sku },
        { productId: p5.id, title: p5.title, price: p5.price, qty: 1, lineTotal: p5.price, image: p5.image, sku: p5.sku },
      ],
      total: p4.price * 3 + p5.price,
      status: 'packed',
      createdAtMillis: now - 1000 * 60 * 60 * 26,
    },
    {
      id: 'demo_order_004',
      customer: {
        name: 'Silje Berg',
        email: 'silje.demo@vaskmedmeg.no',
        phone: '45440004',
        address: 'Bryggekanten 9, 5003 Bergen',
        note: '',
      },
      items: [
        { productId: p2.id, title: p2.title, price: p2.price, qty: 4, lineTotal: p2.price * 4, image: p2.image, sku: p2.sku },
      ],
      total: p2.price * 4,
      status: 'sent',
      createdAtMillis: now - 1000 * 60 * 60 * 52,
    },
    {
      id: 'demo_order_005',
      customer: {
        name: 'Tone Dahl',
        email: 'tone.demo@vaskmedmeg.no',
        phone: '45440005',
        address: 'Parkveien 12, 7012 Trondheim',
        note: 'Demoordre for visning i admin.',
      },
      items: [
        { productId: p5.id, title: p5.title, price: p5.price, qty: 1, lineTotal: p5.price, image: p5.image, sku: p5.sku },
        { productId: p1.id, title: p1.title, price: p1.price, qty: 1, lineTotal: p1.price, image: p1.image, sku: p1.sku },
      ],
      total: p5.price + p1.price,
      status: 'cancelled',
      createdAtMillis: now - 1000 * 60 * 60 * 96,
    },
  ];
}

export async function seedDemoShopOrders() {
  const products = await listShopProducts();
  const baseProducts = (products.length > 0 ? products : DEFAULT_SHOP_PRODUCTS).slice(0, 5);
  if (baseProducts.length < 5) throw new Error('Need at least 5 products for demo orders.');

  const demoOrders = buildDemoOrders(baseProducts);
  const batch = writeBatch(db);

  demoOrders.forEach((order) => {
    batch.set(
      doc(db, 'shopOrders', order.id),
      {
        customer: order.customer,
        items: order.items,
        total: order.total,
        currency: 'NOK',
        status: order.status,
        source: 'demo',
        createdAt: new Date(order.createdAtMillis),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  });

  await batch.commit();
}

export async function clearDemoShopOrders() {
  const snap = await getDocs(query(collection(db, 'shopOrders'), where('source', '==', 'demo')));
  if (snap.empty) return;

  const batch = writeBatch(db);
  snap.docs.forEach((order) => batch.delete(order.ref));
  await batch.commit();
}

function normaliseOrder(id, data) {
  const items = Array.isArray(data.items) ? data.items : [];
  const status = data.status ?? 'new';
  return {
    id,
    customer: data.customer ?? {},
    items,
    total: Number(data.total ?? items.reduce((sum, item) => sum + Number(item.lineTotal ?? 0), 0)),
    currency: data.currency ?? 'NOK',
    status,
    statusLabel: ORDER_STATUSES.find((s) => s.value === status)?.label ?? status,
    source: data.source ?? 'site',
    createdAtMillis: toMillis(data.createdAt),
    updatedAtMillis: toMillis(data.updatedAt),
    raw: data,
  };
}

export async function listShopOrders() {
  const snap = await getDocs(collection(db, 'shopOrders'));
  return snap.docs
    .map((d) => normaliseOrder(d.id, d.data()))
    .sort((a, b) => (b.createdAtMillis ?? 0) - (a.createdAtMillis ?? 0));
}

export async function updateShopOrderStatus(id, status) {
  await updateDoc(doc(db, 'shopOrders', id), {
    status,
    updatedAt: serverTimestamp(),
  });
}

export async function listShopEvents() {
  const snap = await getDocs(collection(db, 'shopEvents'));
  return snap.docs.map((d) => ({
    id: d.id,
    ...d.data(),
    createdAtMillis: toMillis(d.data().createdAt),
  }));
}

export async function getShopOverview() {
  const [products, orders, events] = await Promise.all([
    listShopProducts(),
    listShopOrders(),
    listShopEvents().catch(() => []),
  ]);
  return { products, orders, events };
}

/* ----------------------------- site settings ---------------------------- */

export async function getSiteSettings() {
  const ref = doc(db, 'settings', 'siteConfig');
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    return DEFAULT_SITE_CONFIG;
  }
  return { ...DEFAULT_SITE_CONFIG, ...snap.data() };
}

export async function saveSiteSettings(settings) {
  const ref = doc(db, 'settings', 'siteConfig');
  await setDoc(ref, {
    ...settings,
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

export async function getPrivateConfig() {
  const ref = doc(db, 'settings', 'privateConfig');
  const snap = await getDoc(ref);
  return snap.exists() ? snap.data() : { stripeSecretKey: '', stripeWebhookSecret: '' };
}

export async function savePrivateConfig(config) {
  const ref = doc(db, 'settings', 'privateConfig');
  await setDoc(ref, {
    ...config,
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

/* ----------------------------- blog posts ------------------------------- */

export async function listBlogPosts() {
  const snap = await getDocs(collection(db, 'blogPosts'));
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      title: data.title ?? '',
      slug: data.slug ?? d.id,
      excerpt: data.excerpt ?? '',
      content: data.content ?? '',
      image: data.image ?? '',
      category: data.category ?? 'Renholdstips',
      published: data.published !== false,
      featured: data.featured === true,
      seoTitle: data.seoTitle ?? '',
      seoDescription: data.seoDescription ?? '',
      createdAtMillis: toMillis(data.createdAt),
      updatedAtMillis: toMillis(data.updatedAt),
    };
  }).sort((a, b) => (b.createdAtMillis ?? 0) - (a.createdAtMillis ?? 0));
}

export async function saveBlogPost(post) {
  const id = post.id || post.slug || slugify(post.title);
  const payload = {
    title: post.title.trim(),
    slug: post.slug.trim() || id,
    excerpt: post.excerpt.trim(),
    content: post.content,
    image: post.image.trim(),
    category: post.category,
    published: post.published !== false,
    featured: post.featured === true,
    seoTitle: post.seoTitle?.trim() || '',
    seoDescription: post.seoDescription?.trim() || '',
    updatedAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'blogPosts', id), post.id ? payload : { ...payload, createdAt: serverTimestamp() }, { merge: true });
  return id;
}

export async function deleteBlogPost(id) {
  await deleteDoc(doc(db, 'blogPosts', id));
}

function slugify(name) {
  return (
    String(name)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[æ]/g, 'ae')
      .replace(/[ø]/g, 'o')
      .replace(/[å]/g, 'a')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || `room_${Date.now()}`
  );
}

export { WEEK_KEYS, DAY_KEYS };
