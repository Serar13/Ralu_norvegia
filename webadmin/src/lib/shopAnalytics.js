// -----------------------------------------------------------------------------
// Pure aggregation helpers for Vaskmedmeg Shop Analytics & Customers.
// Zero external dependencies; Europe/Oslo aware for weekday/hour heatmap.
// -----------------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

export function startOfDayMs(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function endOfDayMs(date) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

/**
 * Returns { startMs, endMs, prevStartMs, prevEndMs, bucket } for a preset or custom range.
 */
export function resolveDateRange(preset, customFrom, customTo, nowMs = Date.now()) {
  const now = new Date(nowMs);
  let startMs;
  let endMs = nowMs;

  if (preset === 'today') {
    startMs = startOfDayMs(now);
    endMs = endOfDayMs(now);
  } else if (preset === 'yesterday') {
    const y = new Date(nowMs - DAY_MS);
    startMs = startOfDayMs(y);
    endMs = endOfDayMs(y);
  } else if (preset === '7d') {
    startMs = startOfDayMs(nowMs - 6 * DAY_MS);
    endMs = endOfDayMs(now);
  } else if (preset === '30d') {
    startMs = startOfDayMs(nowMs - 29 * DAY_MS);
    endMs = endOfDayMs(now);
  } else if (preset === '90d') {
    startMs = startOfDayMs(nowMs - 89 * DAY_MS);
    endMs = endOfDayMs(now);
  } else if (preset === 'ytd') {
    const jan1 = new Date(now.getFullYear(), 0, 1);
    startMs = startOfDayMs(jan1);
    endMs = endOfDayMs(now);
  } else if (preset === '12m') {
    const yearAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    startMs = startOfDayMs(yearAgo);
    endMs = endOfDayMs(now);
  } else if (preset === 'custom' && customFrom && customTo) {
    const f = new Date(`${customFrom}T00:00:00`);
    const t = new Date(`${customTo}T23:59:59.999`);
    startMs = Number.isNaN(f.getTime()) ? startOfDayMs(nowMs - 29 * DAY_MS) : f.getTime();
    endMs = Number.isNaN(t.getTime()) ? endOfDayMs(now) : Math.max(startMs + HOUR_MS, t.getTime());
  } else {
    startMs = startOfDayMs(nowMs - 29 * DAY_MS);
    endMs = endOfDayMs(now);
  }

  const spanMs = Math.max(HOUR_MS, endMs - startMs);
  const prevEndMs = startMs - 1;
  const prevStartMs = prevEndMs - spanMs;

  const spanDays = spanMs / DAY_MS;
  let bucket = 'day';
  if (spanDays <= 1.2) bucket = 'hour';
  else if (spanDays <= 92) bucket = 'day';
  else if (spanDays <= 185) bucket = 'week';
  else bucket = 'month';

  return { startMs, endMs, prevStartMs, prevEndMs, bucket, spanDays };
}

export function percentDelta(current, previous) {
  if (!previous && !current) return { pct: 0, direction: 'flat', isNew: false };
  if (!previous && current > 0) return { pct: 100, direction: 'up', isNew: true };
  const raw = ((current - previous) / Math.abs(previous)) * 100;
  const pct = Math.round(raw * 10) / 10;
  if (pct > 0) return { pct, direction: 'up', isNew: false };
  if (pct < 0) return { pct, direction: 'down', isNew: false };
  return { pct: 0, direction: 'flat', isNew: false };
}

function customerKey(order) {
  const email = String(order.customer?.email ?? '').trim().toLowerCase();
  if (email) return email;
  const phone = String(order.customer?.phone ?? '').replace(/\s+/g, '');
  if (phone) return `phone:${phone}`;
  const name = String(order.customer?.name ?? '').trim().toLowerCase();
  return name ? `name:${name}` : `order:${order.id}`;
}

function orderDiscountAmount(order) {
  if (Number(order.discountTotal ?? 0) > 0) return Number(order.discountTotal);
  if (Array.isArray(order.discounts) && order.discounts.length) {
    return order.discounts.reduce((s, d) => s + Number(d.amount ?? 0), 0);
  }
  return order.items.reduce((sum, item) => {
    if (item.originalPrice && item.originalPrice > item.price) {
      return sum + (item.originalPrice - item.price) * Number(item.qty ?? 1);
    }
    return sum;
  }, 0);
}

function countVisitors(events) {
  const viewEvents = events.filter((e) => e.type === 'site_view');
  if (!viewEvents.length) return 0;
  const sids = new Set();
  let withoutSid = 0;
  viewEvents.forEach((e) => {
    const sid = e.data?.sid;
    if (sid) sids.add(String(sid));
    else withoutSid += 1;
  });
  return sids.size > 0 ? sids.size + withoutSid : viewEvents.length;
}

function countUniqueByEventType(events, type) {
  const list = events.filter((e) => e.type === type);
  if (!list.length) return 0;
  const sids = new Set();
  let withoutSid = 0;
  list.forEach((e) => {
    const sid = e.data?.sid;
    if (sid) sids.add(String(sid));
    else withoutSid += 1;
  });
  return sids.size > 0 ? sids.size + withoutSid : list.length;
}

function buildBuckets(startMs, endMs, bucket, locale) {
  const list = [];
  if (bucket === 'hour') {
    const base = startOfDayMs(startMs);
    for (let h = 0; h < 24; h += 1) {
      const from = base + h * HOUR_MS;
      const to = from + HOUR_MS - 1;
      list.push({
        from,
        to,
        label: `${String(h).padStart(2, '0')}:00`,
        shortLabel: `${String(h).padStart(2, '0')}`,
      });
    }
    return list;
  }

  if (bucket === 'day') {
    let cursor = startOfDayMs(startMs);
    const end = endOfDayMs(endMs);
    while (cursor <= end) {
      const d = new Date(cursor);
      const from = cursor;
      const to = endOfDayMs(d);
      list.push({
        from,
        to,
        label: d.toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' }),
        shortLabel: d.toLocaleDateString(locale, { day: '2-digit', month: 'short' }),
      });
      cursor += DAY_MS;
    }
    return list;
  }

  if (bucket === 'week') {
    let cursor = startOfDayMs(startMs);
    const end = endOfDayMs(endMs);
    while (cursor <= end) {
      const from = cursor;
      const to = Math.min(end, cursor + 7 * DAY_MS - 1);
      const d = new Date(from);
      list.push({
        from,
        to,
        label: `${d.toLocaleDateString(locale, { day: '2-digit', month: 'short' })} – ${new Date(to).toLocaleDateString(locale, { day: '2-digit', month: 'short' })}`,
        shortLabel: d.toLocaleDateString(locale, { day: '2-digit', month: 'short' }),
      });
      cursor += 7 * DAY_MS;
    }
    return list;
  }

  // month
  const startDate = new Date(startMs);
  let y = startDate.getFullYear();
  let m = startDate.getMonth();
  const endDate = new Date(endMs);
  const endYM = endDate.getFullYear() * 12 + endDate.getMonth();
  while (y * 12 + m <= endYM) {
    const fromDate = new Date(y, m, 1, 0, 0, 0, 0);
    const toDate = new Date(y, m + 1, 0, 23, 59, 59, 999);
    list.push({
      from: fromDate.getTime(),
      to: toDate.getTime(),
      label: fromDate.toLocaleDateString(locale, { month: 'long', year: 'numeric' }),
      shortLabel: fromDate.toLocaleDateString(locale, { month: 'short' }),
    });
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
  }
  return list;
}

function summarizePeriod(orders, events, allNonCancelledOrders, startMs) {
  const validOrders = orders.filter((o) => o.status !== 'cancelled');
  const revenue = validOrders.reduce((sum, o) => sum + Number(o.total ?? 0), 0);
  const orderCount = validOrders.length;
  const aov = orderCount > 0 ? revenue / orderCount : 0;
  const visitors = countVisitors(events);
  const conversionRate = visitors > 0 ? (orderCount / visitors) * 100 : 0;
  const discountsGiven = validOrders.reduce((sum, o) => sum + orderDiscountAmount(o), 0);
  const unitsSold = validOrders.reduce(
    (sum, o) => sum + o.items.reduce((s, i) => s + Number(i.qty ?? 0), 0),
    0,
  );

  // Returning customers in period: customers who placed >= 1 valid order in period AND
  // either placed an earlier order before startMs OR placed >= 2 valid orders in period.
  const priorCustomers = new Set();
  allNonCancelledOrders.forEach((o) => {
    if (o.createdAtMillis && o.createdAtMillis < startMs) {
      priorCustomers.add(customerKey(o));
    }
  });

  const periodCounts = new Map();
  validOrders.forEach((o) => {
    const k = customerKey(o);
    periodCounts.set(k, (periodCounts.get(k) ?? 0) + 1);
  });

  let returningCount = 0;
  periodCounts.forEach((cnt, key) => {
    if (cnt >= 2 || priorCustomers.has(key)) returningCount += 1;
  });
  const returningRate = periodCounts.size > 0 ? (returningCount / periodCounts.size) * 100 : 0;

  return {
    revenue,
    orderCount,
    aov,
    visitors,
    conversionRate,
    returningRate,
    discountsGiven,
    unitsSold,
    uniqueCustomers: periodCounts.size,
  };
}

function populateSeries(buckets, orders, events, allValidOrders) {
  const validOrders = orders.filter((o) => o.status !== 'cancelled');
  const priorByBucket = new Set();
  const firstStart = buckets[0]?.from ?? 0;
  allValidOrders.forEach((o) => {
    if (o.createdAtMillis && o.createdAtMillis < firstStart) {
      priorByBucket.add(customerKey(o));
    }
  });

  return buckets.map((b) => {
    const bOrders = validOrders.filter(
      (o) => o.createdAtMillis != null && o.createdAtMillis >= b.from && o.createdAtMillis <= b.to,
    );
    const bEvents = events.filter(
      (e) => e.createdAtMillis != null && e.createdAtMillis >= b.from && e.createdAtMillis <= b.to,
    );
    const revenue = bOrders.reduce((s, o) => s + Number(o.total ?? 0), 0);
    const orderCount = bOrders.length;
    const aov = orderCount > 0 ? revenue / orderCount : 0;
    const visitors = countVisitors(bEvents);
    const conversion = visitors > 0 ? (orderCount / visitors) * 100 : 0;
    const discounts = bOrders.reduce((s, o) => s + orderDiscountAmount(o), 0);
    const units = bOrders.reduce((s, o) => s + o.items.reduce((is, i) => is + Number(i.qty ?? 0), 0), 0);

    const bCust = new Map();
    bOrders.forEach((o) => {
      const k = customerKey(o);
      bCust.set(k, (bCust.get(k) ?? 0) + 1);
    });
    let ret = 0;
    bCust.forEach((cnt, k) => {
      if (cnt >= 2 || priorByBucket.has(k)) ret += 1;
      priorByBucket.add(k);
    });
    const returning = bCust.size > 0 ? (ret / bCust.size) * 100 : 0;

    return {
      ...b,
      revenue,
      orders: orderCount,
      aov,
      visitors,
      conversion,
      returning,
      discounts,
      units,
    };
  });
}

function getOsloWeekdayHour(ms) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Oslo',
      weekday: 'short',
      hour: '2-digit',
      hour12: false,
    }).formatToParts(new Date(ms));
    const wdMap = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
    const wdStr = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
    const hrRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
    const hour = hrRaw === 24 ? 0 : hrRaw;
    return { weekday: wdMap[wdStr] ?? 0, hour };
  } catch {
    const d = new Date(ms);
    return { weekday: (d.getDay() + 6) % 7, hour: d.getHours() };
  }
}

export function buildHeatmap(orders) {
  const grid = Array.from({ length: 7 }, () =>
    Array.from({ length: 24 }, () => ({ orders: 0, revenue: 0 })),
  );
  const valid = orders.filter((o) => o.status !== 'cancelled' && o.createdAtMillis);
  let maxOrders = 0;

  valid.forEach((o) => {
    const { weekday, hour } = getOsloWeekdayHour(o.createdAtMillis);
    const cell = grid[weekday][hour];
    cell.orders += 1;
    cell.revenue += Number(o.total ?? 0);
    if (cell.orders > maxOrders) maxOrders = cell.orders;
  });

  // Find peak 2-hour window and quietest waking 2-hour window (09:00–21:00) for Happy Hour
  let peak = { weekday: 0, hour: 12, orders: 0, revenue: 0 };
  let quiet = { weekday: 1, hour: 14, orders: Infinity, revenue: Infinity };

  for (let d = 0; d < 7; d += 1) {
    for (let h = 0; h < 23; h += 1) {
      const oSum = grid[d][h].orders + grid[d][h + 1].orders;
      const rSum = grid[d][h].revenue + grid[d][h + 1].revenue;
      if (oSum > peak.orders || (oSum === peak.orders && rSum > peak.revenue)) {
        peak = { weekday: d, hour: h, orders: oSum, revenue: rSum };
      }
      if (h >= 9 && h <= 19) {
        if (oSum < quiet.orders || (oSum === quiet.orders && rSum < quiet.revenue)) {
          quiet = { weekday: d, hour: h, orders: oSum, revenue: rSum };
        }
      }
    }
  }

  return {
    grid,
    maxOrders,
    totalOrders: valid.length,
    peak: valid.length ? peak : null,
    quiet: valid.length ? quiet : null,
  };
}

function normalisePaymentMethod(raw) {
  const v = String(raw ?? '').toLowerCase().trim();
  if (v.includes('vipps')) return 'vipps';
  if (v.includes('stripe') || v.includes('card') || v.includes('kort')) return 'card';
  if (v.includes('klarna')) return 'klarna';
  if (v.includes('bank') || v.includes('faktura') || v.includes('invoice')) return 'bank';
  return 'other';
}

function normaliseSource(raw) {
  const v = String(raw ?? '').toLowerCase().trim();
  if (v.includes('insta') || v === 'ig') return 'instagram';
  if (v.includes('goog')) return 'google';
  if (v.includes('face') || v === 'fb') return 'facebook';
  if (!v || v === 'direct' || v === '(direct)' || v === 'none') return 'direct';
  return 'other';
}

function normaliseDevice(raw) {
  const v = String(raw ?? '').toLowerCase().trim();
  if (v.includes('mob') || v.includes('phone') || v.includes('ios') || v.includes('android')) return 'mobile';
  if (v.includes('tab') || v.includes('ipad')) return 'tablet';
  if (v.includes('desk') || v.includes('mac') || v.includes('win') || v.includes('linux')) return 'desktop';
  return 'other';
}

export function computeShopAnalytics({ products, orders, events, preset, customFrom, customTo, locale = 'nb-NO', nowMs = Date.now() }) {
  const range = resolveDateRange(preset, customFrom, customTo, nowMs);
  const { startMs, endMs, prevStartMs, prevEndMs, bucket } = range;

  const allValidOrders = orders.filter((o) => o.status !== 'cancelled');
  const currentOrders = orders.filter(
    (o) => o.createdAtMillis != null && o.createdAtMillis >= startMs && o.createdAtMillis <= endMs,
  );
  const prevOrders = orders.filter(
    (o) => o.createdAtMillis != null && o.createdAtMillis >= prevStartMs && o.createdAtMillis <= prevEndMs,
  );
  const currentEvents = events.filter(
    (e) => e.createdAtMillis != null && e.createdAtMillis >= startMs && e.createdAtMillis <= endMs,
  );
  const prevEvents = events.filter(
    (e) => e.createdAtMillis != null && e.createdAtMillis >= prevStartMs && e.createdAtMillis <= prevEndMs,
  );

  const current = summarizePeriod(currentOrders, currentEvents, allValidOrders, startMs);
  const previous = summarizePeriod(prevOrders, prevEvents, allValidOrders, prevStartMs);

  const curBuckets = buildBuckets(startMs, endMs, bucket, locale);
  const prevBuckets = buildBuckets(prevStartMs, prevEndMs, bucket, locale);

  const series = populateSeries(curBuckets, currentOrders, currentEvents, allValidOrders);
  const prevSeries = populateSeries(prevBuckets, prevOrders, prevEvents, allValidOrders);

  // Funnel
  const validCurrentOrders = currentOrders.filter((o) => o.status !== 'cancelled');
  const visits = countVisitors(currentEvents);
  const productViews = countUniqueByEventType(currentEvents, 'product_view');
  const addToCart = countUniqueByEventType(currentEvents, 'add_to_cart');
  const checkoutStarted = countUniqueByEventType(currentEvents, 'checkout_started');
  const orderEventCount = Math.max(
    countUniqueByEventType(currentEvents, 'order_paid'),
    countUniqueByEventType(currentEvents, 'order_created'),
  );
  const purchases = Math.max(validCurrentOrders.length, orderEventCount);

  const funnelSteps = [
    { key: 'visit', count: visits },
    { key: 'product', count: productViews },
    { key: 'cart', count: addToCart },
    { key: 'checkout', count: checkoutStarted },
    { key: 'purchase', count: purchases },
  ];

  // Product lookup for category fallback
  const productById = new Map(products.map((p) => [p.id, p]));

  // Top products & Category sales
  const topProductMap = new Map();
  const categoryMap = new Map();
  let totalItemRevenue = 0;

  validCurrentOrders.forEach((order) => {
    order.items.forEach((item) => {
      const prod = productById.get(item.productId);
      const rev = Number(item.lineTotal ?? Number(item.price ?? 0) * Number(item.qty ?? 0));
      const qty = Number(item.qty ?? 0);
      totalItemRevenue += rev;

      const pKey = item.productId || item.title;
      const curP = topProductMap.get(pKey) ?? {
        id: item.productId || pKey,
        title: item.title || prod?.title || 'Ukjent produkt',
        image: item.image || prod?.image || '',
        qty: 0,
        revenue: 0,
      };
      curP.qty += qty;
      curP.revenue += rev;
      topProductMap.set(pKey, curP);

      const cat = item.category || prod?.category || 'Andre produkter';
      const curC = categoryMap.get(cat) ?? { category: cat, revenue: 0, units: 0 };
      curC.revenue += rev;
      curC.units += qty;
      categoryMap.set(cat, curC);
    });
  });

  const topProducts = [...topProductMap.values()]
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8)
    .map((p) => ({
      ...p,
      share: totalItemRevenue > 0 ? (p.revenue / totalItemRevenue) * 100 : 0,
    }));

  const categories = [...categoryMap.values()]
    .sort((a, b) => b.revenue - a.revenue)
    .map((c) => ({
      ...c,
      share: totalItemRevenue > 0 ? (c.revenue / totalItemRevenue) * 100 : 0,
    }));

  // Payment methods
  const paymentMap = new Map();
  validCurrentOrders.forEach((order) => {
    const key = normalisePaymentMethod(order.paymentMethod || order.customer?.paymentMethod);
    const cur = paymentMap.get(key) ?? { key, count: 0, revenue: 0 };
    cur.count += 1;
    cur.revenue += Number(order.total ?? 0);
    paymentMap.set(key, cur);
  });
  const paymentMethods = [...paymentMap.values()].sort((a, b) => b.count - a.count);

  // Traffic sources & Devices from site_view events
  const viewEvents = currentEvents.filter((e) => e.type === 'site_view');
  const sourceMap = new Map();
  const deviceMap = new Map();
  const seenSidSource = new Set();
  const seenSidDevice = new Set();

  viewEvents.forEach((e) => {
    const sid = e.data?.sid ? String(e.data.sid) : e.id;
    const src = normaliseSource(e.data?.source || e.source);
    const dev = normaliseDevice(e.data?.device);

    if (!seenSidSource.has(`${sid}:${src}`)) {
      seenSidSource.add(`${sid}:${src}`);
      const cur = sourceMap.get(src) ?? { key: src, count: 0 };
      cur.count += 1;
      sourceMap.set(src, cur);
    }
    if (!seenSidDevice.has(`${sid}:${dev}`)) {
      seenSidDevice.add(`${sid}:${dev}`);
      const cur = deviceMap.get(dev) ?? { key: dev, count: 0 };
      cur.count += 1;
      deviceMap.set(dev, cur);
    }
  });

  const trafficSources = [...sourceMap.values()].sort((a, b) => b.count - a.count);
  const devices = [...deviceMap.values()].sort((a, b) => b.count - a.count);

  // Discount codes performance
  const discountMap = new Map();
  validCurrentOrders.forEach((order) => {
    if (Array.isArray(order.discounts) && order.discounts.length) {
      order.discounts.forEach((d) => {
        const label = d.code || d.title || 'Rabatt';
        const cur = discountMap.get(label) ?? { code: label, uses: 0, revenue: 0, discountGiven: 0 };
        cur.uses += 1;
        cur.revenue += Number(order.total ?? 0);
        cur.discountGiven += Number(d.amount ?? 0);
        discountMap.set(label, cur);
      });
    } else if (order.discountCode || Number(order.discountTotal ?? 0) > 0) {
      const label = order.discountCode || 'Manuell rabatt';
      const cur = discountMap.get(label) ?? { code: label, uses: 0, revenue: 0, discountGiven: 0 };
      cur.uses += 1;
      cur.revenue += Number(order.total ?? 0);
      cur.discountGiven += Number(order.discountTotal ?? 0);
      discountMap.set(label, cur);
    }
  });
  const discountCodes = [...discountMap.values()].sort((a, b) => b.revenue - a.revenue);

  // Live now metrics
  const fiveMinAgo = nowMs - 5 * 60 * 1000;
  const recentEvents = events.filter((e) => e.createdAtMillis != null && e.createdAtMillis >= fiveMinAgo);
  const recentSids = new Set();
  let recentNoSid = 0;
  recentEvents.forEach((e) => {
    if (e.data?.sid) recentSids.add(String(e.data.sid));
    else recentNoSid += 1;
  });
  const activeVisitorsNow = recentSids.size > 0 ? recentSids.size : recentNoSid;

  const todayStart = startOfDayMs(nowMs);
  const todayOrders = allValidOrders.filter((o) => o.createdAtMillis != null && o.createdAtMillis >= todayStart);
  const todayRevenue = todayOrders.reduce((s, o) => s + Number(o.total ?? 0), 0);
  const latestOrderMs = allValidOrders[0]?.createdAtMillis ?? null;

  // Heatmap (use selected period orders; if empty, fallback to all orders for helpful pattern)
  const heatmap = buildHeatmap(validCurrentOrders.length ? validCurrentOrders : allValidOrders);

  // Action alerts
  const lowStockProducts = products
    .filter((p) => p.active && Number(p.inventory ?? 0) <= 5)
    .sort((a, b) => a.inventory - b.inventory);
  const openOrders = orders.filter((o) => ['new', 'processing'].includes(o.status));
  const reviewOrders = orders.filter((o) => o.needsReview && o.status !== 'cancelled');

  return {
    range,
    current,
    previous,
    deltas: {
      revenue: percentDelta(current.revenue, previous.revenue),
      orders: percentDelta(current.orderCount, previous.orderCount),
      aov: percentDelta(current.aov, previous.aov),
      conversion: percentDelta(current.conversionRate, previous.conversionRate),
      visitors: percentDelta(current.visitors, previous.visitors),
      returning: percentDelta(current.returningRate, previous.returningRate),
      discounts: percentDelta(current.discountsGiven, previous.discountsGiven),
      units: percentDelta(current.unitsSold, previous.unitsSold),
    },
    series,
    prevSeries,
    funnelSteps,
    topProducts,
    categories,
    paymentMethods,
    trafficSources,
    devices,
    discountCodes,
    heatmap,
    live: {
      activeVisitorsNow,
      todayRevenue,
      todayOrdersCount: todayOrders.length,
      latestOrderMs,
    },
    alerts: {
      lowStockProducts,
      openOrdersCount: openOrders.length,
      reviewOrdersCount: reviewOrders.length,
    },
    periodOrders: currentOrders,
  };
}

export function buildInsights(analytics, at, formatCurrency) {
  const list = [];
  const { current, previous, deltas, topProducts, devices, paymentMethods, heatmap } = analytics;

  if (current.orderCount === 0 && current.visitors === 0) {
    return [{ tone: 'neutral', text: at('dash.insights.empty') }];
  }

  if (previous.revenue > 0 && Math.abs(deltas.revenue.pct) >= 1) {
    if (deltas.revenue.direction === 'up') {
      list.push({
        tone: 'positive',
        text: at('dash.insights.revenueUp', {
          pct: Math.abs(deltas.revenue.pct),
          rev: formatCurrency(current.revenue),
          prev: formatCurrency(previous.revenue),
        }),
      });
    } else if (deltas.revenue.direction === 'down') {
      list.push({
        tone: 'warn',
        text: at('dash.insights.revenueDown', { pct: Math.abs(deltas.revenue.pct) }),
      });
    }
  }

  if (topProducts.length > 0) {
    const top = topProducts[0];
    list.push({
      tone: 'positive',
      text: at('dash.insights.topProduct', {
        title: top.title,
        pct: Math.round(top.share),
        qty: top.qty,
      }),
    });
  }

  if (current.uniqueCustomers >= 2) {
    const pct = Math.round(current.returningRate);
    list.push({
      tone: pct >= 25 ? 'positive' : 'neutral',
      text: at(pct >= 25 ? 'dash.insights.returningHigh' : 'dash.insights.returningLow', { pct }),
    });
  }

  const totalDev = devices.reduce((s, d) => s + d.count, 0);
  const mobile = devices.find((d) => d.key === 'mobile');
  if (totalDev > 0 && mobile) {
    const pct = Math.round((mobile.count / totalDev) * 100);
    if (pct >= 50) {
      list.push({ tone: 'neutral', text: at('dash.insights.mobileShare', { pct }) });
    }
  }

  const totalPay = paymentMethods.reduce((s, p) => s + p.count, 0);
  const vipps = paymentMethods.find((p) => p.key === 'vipps');
  if (totalPay > 0 && vipps) {
    const pct = Math.round((vipps.count / totalPay) * 100);
    if (pct >= 40) {
      list.push({ tone: 'positive', text: at('dash.insights.vippsShare', { pct }) });
    }
  }

  if (heatmap.quiet && list.length < 5) {
    const weekdays = at('weekdaysFull');
    list.push({
      tone: 'tip',
      text: at('dash.insights.quietHappyHour', {
        day: Array.isArray(weekdays) ? weekdays[heatmap.quiet.weekday] : '',
        hour: String(heatmap.quiet.hour).padStart(2, '0'),
        end: String(heatmap.quiet.hour + 2).padStart(2, '0'),
      }),
    });
  }

  if (current.aov > 0 && list.length < 3) {
    list.push({
      tone: 'neutral',
      text: at('dash.insights.aovHigh', { aov: formatCurrency(current.aov) }),
    });
  }

  return list.slice(0, 5);
}

/**
 * Aggregates customers from shopOrders by lowercase email (or fallback key).
 */
export function aggregateCustomers(orders, nowMs = Date.now()) {
  const map = new Map();

  orders.forEach((order) => {
    const email = String(order.customer?.email ?? '').trim().toLowerCase();
    const key = email || customerKey(order);
    const existing = map.get(key) ?? {
      id: key,
      name: order.customer?.name || '',
      email: email || '',
      phone: order.customer?.phone || '',
      address: order.customer?.address || '',
      orders: [],
      validOrderCount: 0,
      totalSpent: 0,
      discountOrderCount: 0,
      firstOrderMs: null,
      lastOrderMs: null,
    };

    if (!existing.name && order.customer?.name) existing.name = order.customer.name;
    if (!existing.phone && order.customer?.phone) existing.phone = order.customer.phone;
    if (!existing.address && order.customer?.address) existing.address = order.customer.address;

    existing.orders.push(order);
    if (order.status !== 'cancelled') {
      existing.validOrderCount += 1;
      existing.totalSpent += Number(order.total ?? 0);
      if (orderDiscountAmount(order) > 0 || order.discountCode) {
        existing.discountOrderCount += 1;
      }
    }

    if (order.createdAtMillis) {
      if (!existing.firstOrderMs || order.createdAtMillis < existing.firstOrderMs) {
        existing.firstOrderMs = order.createdAtMillis;
      }
      if (!existing.lastOrderMs || order.createdAtMillis > existing.lastOrderMs) {
        existing.lastOrderMs = order.createdAtMillis;
      }
    }

    map.set(key, existing);
  });

  const list = [...map.values()].map((c) => {
    c.orders.sort((a, b) => (b.createdAtMillis ?? 0) - (a.createdAtMillis ?? 0));
    return {
      ...c,
      orderCount: c.validOrderCount,
      allOrdersCount: c.orders.length,
      aov: c.validOrderCount > 0 ? c.totalSpent / c.validOrderCount : 0,
      segments: [],
    };
  });

  // Compute top 10% spend threshold for VIP
  const spenders = list.filter((c) => c.totalSpent > 0).sort((a, b) => b.totalSpent - a.totalSpent);
  const top10Idx = Math.max(0, Math.ceil(spenders.length * 0.1) - 1);
  const top10Threshold = spenders.length >= 3 ? spenders[top10Idx]?.totalSpent ?? Infinity : Infinity;

  const thirtyDaysAgo = nowMs - 30 * DAY_MS;
  const ninetyDaysAgo = nowMs - 90 * DAY_MS;

  list.forEach((c) => {
    const segs = [];
    if (c.totalSpent >= 2000 || (c.totalSpent > 0 && c.totalSpent >= top10Threshold)) {
      segs.push('vip');
    }
    if (c.validOrderCount === 1 && c.firstOrderMs && c.firstOrderMs >= thirtyDaysAgo) {
      segs.push('new');
    }
    if (c.validOrderCount >= 2) {
      segs.push('returning');
    }
    if (c.lastOrderMs && c.lastOrderMs < ninetyDaysAgo) {
      segs.push('at_risk');
    }
    if (c.validOrderCount > 0 && c.discountOrderCount / c.validOrderCount >= 0.5) {
      segs.push('discount_hunter');
    }
    c.segments = segs;
  });

  // Summary KPIs
  const totalCustomers = list.length;
  const returningCustomers = list.filter((c) => c.validOrderCount >= 2).length;
  const repeatRate = totalCustomers > 0 ? (returningCustomers / totalCustomers) * 100 : 0;
  const totalRevenue = list.reduce((s, c) => s + c.totalSpent, 0);
  const avgLtv = totalCustomers > 0 ? totalRevenue / totalCustomers : 0;

  const monthStart = new Date(nowMs);
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const newThisMonth = list.filter((c) => c.firstOrderMs && c.firstOrderMs >= monthStart.getTime()).length;

  return {
    customers: list,
    summary: {
      totalCustomers,
      repeatRate,
      avgLtv,
      newThisMonth,
    },
  };
}

/**
 * Generates and downloads a UTF-8 BOM CSV file (Excel-safe for Norwegian æøå).
 */
export function downloadCsv(filename, headers, rows) {
  const escapeCell = (value) => {
    const str = value == null ? '' : String(value);
    if (/[",\n\r;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [headers.map(escapeCell).join(','), ...rows.map((row) => row.map(escapeCell).join(','))];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
