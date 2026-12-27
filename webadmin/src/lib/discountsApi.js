// -----------------------------------------------------------------------------
// Firestore data access & Europe/Oslo live-status helpers for Discounts &
// Happy Hour campaigns in the Vaskmedmeg admin dashboard.
// -----------------------------------------------------------------------------

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import { toMillis } from './api.js';

export const OSLO_TZ = 'Europe/Oslo';

const DEFAULT_SCHEDULE = {
  enabled: false,
  days: [5],
  from: '18:00',
  to: '22:00',
};

function normaliseDays(days) {
  if (!Array.isArray(days)) return [];
  return [...new Set(days.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))];
}

function normaliseTimeStr(value, fallback) {
  const str = String(value ?? '').trim();
  return /^\d{2}:\d{2}$/.test(str) ? str : fallback;
}

function toIsoOrEmpty(value) {
  if (!value) return '';
  if (typeof value?.toDate === 'function') {
    return value.toDate().toISOString();
  }
  if (typeof value === 'number') {
    return new Date(value).toISOString();
  }
  const str = String(value).trim();
  if (!str) return '';
  const parsed = Date.parse(str);
  return Number.isNaN(parsed) ? '' : new Date(parsed).toISOString();
}

export function normaliseDiscount(id, data = {}) {
  const kind = data.kind === 'automatic' ? 'automatic' : 'code';
  const type = ['percent', 'fixed', 'free_shipping'].includes(data.type) ? data.type : 'percent';
  const appliesTo = ['all', 'categories', 'products'].includes(data.appliesTo) ? data.appliesTo : 'all';
  const rawSchedule = data.schedule && typeof data.schedule === 'object' ? data.schedule : DEFAULT_SCHEDULE;

  return {
    id,
    title: String(data.title ?? '').trim(),
    kind,
    code: kind === 'code' ? String(data.code ?? '').trim().toUpperCase() : '',
    type,
    value: type === 'free_shipping' ? 0 : Math.max(0, Number(data.value ?? 0)),
    appliesTo,
    categories: Array.isArray(data.categories) ? data.categories.filter(Boolean) : [],
    productIds: Array.isArray(data.productIds) ? data.productIds.filter(Boolean) : [],
    minSubtotal: Math.max(0, Number(data.minSubtotal ?? 0)),
    startsAt: toIsoOrEmpty(data.startsAt),
    endsAt: toIsoOrEmpty(data.endsAt),
    schedule: {
      enabled: rawSchedule.enabled === true,
      days: normaliseDays(rawSchedule.days),
      from: normaliseTimeStr(rawSchedule.from, '18:00'),
      to: normaliseTimeStr(rawSchedule.to, '22:00'),
    },
    usageLimit: data.usageLimit != null && data.usageLimit !== '' ? Math.max(0, Number(data.usageLimit)) : null,
    usedCount: Math.max(0, Number(data.usedCount ?? 0)),
    combinable: data.combinable === true,
    badge: String(data.badge ?? '').trim(),
    active: data.active !== false,
    createdAtMillis: toMillis(data.createdAt),
    updatedAtMillis: toMillis(data.updatedAt),
  };
}

export async function listDiscounts() {
  const snap = await getDocs(collection(db, 'discounts'));
  return snap.docs
    .map((d) => normaliseDiscount(d.id, d.data()))
    .sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      return (b.updatedAtMillis || b.createdAtMillis || 0) - (a.updatedAtMillis || a.createdAtMillis || 0);
    });
}

export async function saveDiscount(discount) {
  const kind = discount.kind === 'automatic' ? 'automatic' : 'code';
  const type = ['percent', 'fixed', 'free_shipping'].includes(discount.type) ? discount.type : 'percent';
  const appliesTo = ['all', 'categories', 'products'].includes(discount.appliesTo) ? discount.appliesTo : 'all';
  const rawSchedule = discount.schedule || DEFAULT_SCHEDULE;

  const payload = {
    title: String(discount.title ?? '').trim(),
    kind,
    code: kind === 'code' ? String(discount.code ?? '').trim().toUpperCase().replace(/\s+/g, '') : '',
    type,
    value: type === 'free_shipping' ? 0 : Math.max(0, Number(discount.value ?? 0)),
    appliesTo,
    categories: appliesTo === 'categories' ? (discount.categories || []).filter(Boolean) : [],
    productIds: appliesTo === 'products' ? (discount.productIds || []).filter(Boolean) : [],
    minSubtotal: Math.max(0, Number(discount.minSubtotal ?? 0)),
    startsAt: discount.startsAt ? toIsoOrEmpty(discount.startsAt) : null,
    endsAt: discount.endsAt ? toIsoOrEmpty(discount.endsAt) : null,
    schedule: {
      enabled: rawSchedule.enabled === true,
      days: normaliseDays(rawSchedule.days),
      from: normaliseTimeStr(rawSchedule.from, '18:00'),
      to: normaliseTimeStr(rawSchedule.to, '22:00'),
    },
    usageLimit:
      discount.usageLimit !== '' && discount.usageLimit != null && Number(discount.usageLimit) > 0
        ? Math.trunc(Number(discount.usageLimit))
        : null,
    combinable: discount.combinable === true,
    badge: String(discount.badge ?? '').trim(),
    active: discount.active !== false,
    updatedAt: serverTimestamp(),
  };

  if (discount.id) {
    await setDoc(doc(db, 'discounts', discount.id), payload, { merge: true });
    return discount.id;
  }

  const ref = await addDoc(collection(db, 'discounts'), {
    ...payload,
    usedCount: 0,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function toggleDiscountActive(id, active) {
  await updateDoc(doc(db, 'discounts', id), {
    active: Boolean(active),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteDiscount(id) {
  await deleteDoc(doc(db, 'discounts', id));
}

/* -------------------------- Shipping settings --------------------------- */

export async function getShippingConfig() {
  const snap = await getDoc(doc(db, 'settings', 'siteConfig'));
  if (!snap.exists()) {
    return { shippingFee: 79, freeShippingThreshold: 599 };
  }
  const data = snap.data();
  return {
    shippingFee: data.shippingFee !== undefined && data.shippingFee !== null ? Number(data.shippingFee) : 79,
    freeShippingThreshold:
      data.freeShippingThreshold !== undefined && data.freeShippingThreshold !== null
        ? Number(data.freeShippingThreshold)
        : 599,
  };
}

export async function saveShippingConfig({ shippingFee, freeShippingThreshold }) {
  await setDoc(
    doc(db, 'settings', 'siteConfig'),
    {
      shippingFee: Math.max(0, Number(shippingFee) || 0),
      freeShippingThreshold: Math.max(0, Number(freeShippingThreshold) || 0),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

/* --------------------- Europe/Oslo live status math --------------------- */

const WEEKDAY_MAP = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getOsloParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: OSLO_TZ,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = {};
  for (const part of fmt.formatToParts(date)) {
    parts[part.type] = part.value;
  }
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  const second = Number(parts.second);
  return {
    dayOfWeek: WEEKDAY_MAP[parts.weekday] ?? 0,
    hour,
    minute,
    second,
    secondsSinceMidnight: hour * 3600 + minute * 60 + second,
  };
}

function parseHHMMToSeconds(hhmm) {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 3600 + (Number.isFinite(m) ? m : 0) * 60;
}

/**
 * Compute live status for a discount in Europe/Oslo time.
 * Returns: { status: 'live'|'scheduled'|'paused'|'expired', countdownMs: number|null }
 */
export function getDiscountLiveStatus(discount, now = new Date()) {
  if (!discount.active) {
    return { status: 'paused', countdownMs: null };
  }

  const nowMs = now.getTime();
  const startsMs = discount.startsAt ? Date.parse(discount.startsAt) : null;
  const endsMs = discount.endsAt ? Date.parse(discount.endsAt) : null;

  if (discount.usageLimit && discount.usedCount >= discount.usageLimit) {
    return { status: 'expired', countdownMs: null };
  }
  if (endsMs && nowMs > endsMs) {
    return { status: 'expired', countdownMs: null };
  }
  if (startsMs && nowMs < startsMs) {
    return { status: 'scheduled', countdownMs: null };
  }

  const schedule = discount.schedule;
  if (schedule?.enabled) {
    const days = Array.isArray(schedule.days) ? schedule.days : [];
    if (days.length === 0) {
      return { status: 'scheduled', countdownMs: null };
    }
    const oslo = getOsloParts(now);
    const fromSec = parseHHMMToSeconds(schedule.from);
    const toSec = parseHHMMToSeconds(schedule.to);
    const curSec = oslo.secondsSinceMidnight;

    if (fromSec <= toSec) {
      // Standard same-day window (e.g. 18:00 -> 22:00 or 00:00 -> 23:59)
      const effectiveTo = schedule.to === '23:59' ? 86400 : toSec;
      if (days.includes(oslo.dayOfWeek) && curSec >= fromSec && curSec < effectiveTo) {
        let remainingMs = (effectiveTo - curSec) * 1000;
        if (endsMs && endsMs - nowMs < remainingMs) {
          remainingMs = Math.max(0, endsMs - nowMs);
        }
        return { status: 'live', countdownMs: remainingMs };
      }
      return { status: 'scheduled', countdownMs: null };
    } else {
      // Overnight window (e.g. 22:00 -> 02:00)
      const prevDay = (oslo.dayOfWeek + 6) % 7;
      if (days.includes(oslo.dayOfWeek) && curSec >= fromSec) {
        const remainingMs = (86400 - curSec + toSec) * 1000;
        return { status: 'live', countdownMs: remainingMs };
      }
      if (days.includes(prevDay) && curSec < toSec) {
        const remainingMs = (toSec - curSec) * 1000;
        return { status: 'live', countdownMs: remainingMs };
      }
      return { status: 'scheduled', countdownMs: null };
    }
  }

  // No weekly schedule: active right now! Show countdown if endsAt is within 48h.
  const countdownMs = endsMs && endsMs - nowMs > 0 && endsMs - nowMs <= 48 * 3600 * 1000 ? endsMs - nowMs : null;
  return { status: 'live', countdownMs };
}

export function formatCountdown(ms) {
  if (ms == null || ms <= 0) return '00:00:00';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export function generatePromoCode(prefix = 'VASK') {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}${suffix}`;
}
