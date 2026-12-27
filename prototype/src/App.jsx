import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ShoppingBag,
  BarChart3,
  Smartphone,
  Play,
  Pause,
  RotateCcw,
  Hand,
  Bell,
} from 'lucide-react';
import {
  INITIAL_DISCOUNTS,
  INITIAL_ORDERS,
  INITIAL_CUSTOMERS,
  INITIAL_APP_TASKS,
  PRODUCTS,
  UI_TEXT,
} from './data.js';
import StorefrontView from './components/StorefrontView.jsx';
import AdminView from './components/AdminView.jsx';
import AppSynergyView from './components/AppSynergyView.jsx';

function VirtualCursor({ pos, visible }) {
  if (!visible) return null;
  return (
    <div className="virtual-cursor" style={{ left: pos.x, top: pos.y, opacity: visible ? 1 : 0 }}>
      <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
        <path
          d="M4 3L21 12.5L13.5 14.5L10.5 22L4 3Z"
          fill="#23767b"
          stroke="#ffffff"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const videoMode = params.get('video') === '1';
  const initialLang = params.get('lang') === 'ro' ? 'ro' : 'no';
  const initialScene = params.get('scene') || '';

  const [lang, setLang] = useState(initialLang);
  const [tab, setTab] = useState('store'); // store | admin | synergy
  const [adminSub, setAdminSub] = useState('overview');
  const [period, setPeriod] = useState('30d');

  // Shared live demo state (changes in Admin immediately affect Storefront!)
  const [discounts, setDiscounts] = useState(INITIAL_DISCOUNTS);
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(599);
  const [orders, setOrders] = useState(INITIAL_ORDERS);
  const [customers] = useState(INITIAL_CUSTOMERS);
  const [tasks, setTasks] = useState(INITIAL_APP_TASKS);

  const [cart, setCart] = useState({});
  const [cartOpen, setCartOpen] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [appliedCode, setAppliedCode] = useState('');
  const [orderPlaced, setOrderPlaced] = useState(null);

  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [toast, setToast] = useState('');
  const [titleCard, setTitleCard] = useState(null); // { eyebrow, title, subtitle, pills }

  // Tour / Animation engine
  const [activeScenario, setActiveScenario] = useState(initialScene || (videoMode ? 'full' : 'free'));
  const [playing, setPlaying] = useState(Boolean(initialScene || videoMode));
  const [captionKey, setCaptionKey] = useState('');
  const [cursorPos, setCursorPos] = useState({ x: 640, y: 360 });
  const [cursorVisible, setCursorVisible] = useState(false);
  const [ripples, setRipples] = useState([]);
  const runIdRef = useRef(0);

  const text = UI_TEXT[lang];
  const happyHourActive = Boolean(discounts.find((d) => d.id === 'happy-hour-fri')?.active);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3400);
  }, []);

  const resetAll = useCallback(() => {
    runIdRef.current += 1;
    setPlaying(false);
    setActiveScenario('free');
    setCursorVisible(false);
    setCaptionKey('');
    setTab('store');
    setAdminSub('overview');
    setPeriod('30d');
    setDiscounts(INITIAL_DISCOUNTS);
    setFreeShippingThreshold(599);
    setOrders(INITIAL_ORDERS);
    setTasks(INITIAL_APP_TASKS);
    setCart({});
    setCartOpen(false);
    setCodeInput('');
    setAppliedCode('');
    setOrderPlaced(null);
    setSelectedOrderId(null);
    setSelectedCustomerId(null);
  }, []);

  const handleAddToCart = useCallback((productId) => {
    setOrderPlaced(null);
    setCart((c) => ({ ...c, [productId]: (c[productId] || 0) + 1 }));
    setCartOpen(true);
  }, []);

  const handleUpdateQty = useCallback((productId, nextQty) => {
    setCart((c) => {
      const next = { ...c };
      if (nextQty <= 0) delete next[productId];
      else next[productId] = nextQty;
      return next;
    });
  }, []);

  const handleApplyCode = useCallback((code) => {
    const clean = (code || '').trim().toUpperCase();
    if (clean === 'VELKOMMEN10') {
      setAppliedCode('VELKOMMEN10');
      setCodeInput('');
    }
  }, []);

  const handleCheckout = useCallback(
    (total, paymentMethod) => {
      const newOrder = {
        id: `VMM-${2085 + orders.length - INITIAL_ORDERS.length}`,
        customer: {
          name: 'Sofie Nygård',
          email: 'sofie.nygard@eksempel.no',
          phone: '+47 920 55 112',
          address: 'Storgata 24, 4610 Kristiansand',
        },
        items: Object.entries(cart)
          .filter(([, q]) => q > 0)
          .map(([id, qty]) => {
            const p = PRODUCTS.find((pr) => pr.id === id);
            return {
              productId: id,
              title: p.title,
              qty,
              price: happyHourActive ? Math.round(p.price * 0.8) : p.price,
              originalPrice: p.price,
              image: p.image,
            };
          }),
        subtotal: Object.entries(cart).reduce((s, [id, q]) => s + (PRODUCTS.find((p) => p.id === id)?.price || 0) * q, 0),
        discountTotal: Math.max(0, Object.entries(cart).reduce((s, [id, q]) => s + (PRODUCTS.find((p) => p.id === id)?.price || 0) * q, 0) - total),
        discountLabel: [happyHourActive ? 'Happy Hour -20%' : '', appliedCode ? `${appliedCode} -10%` : ''].filter(Boolean).join(' + '),
        shipping: 0,
        total,
        paymentMethod,
        paymentStatus: 'paid',
        status: 'processing',
        trackingNumber: '',
        carrier: 'Posten',
        internalNote: 'Ny ordre fra interaktiv demo',
        createdAt: 'Akkurat nå',
        timeline: [
          { at: 'Nå', text: `Bestilling opprettet og betalt via ${paymentMethod}` },
        ],
      };
      setOrders((prev) => [newOrder, ...prev]);
      setOrderPlaced({ id: newOrder.id, total, paymentMethod });
      setCart({});
      setAppliedCode('');
      showToast(`🔔 Ny ordre #${newOrder.id} (${total} kr via ${paymentMethod})!`);
    },
    [cart, happyHourActive, appliedCode, orders.length, showToast]
  );

  const handleToggleDiscount = useCallback((id) => {
    setDiscounts((list) => list.map((d) => (d.id === id ? { ...d, active: !d.active } : d)));
  }, []);

  const handleAddPresetDiscount = useCallback((preset) => {
    setDiscounts((list) => (list.some((d) => d.id === preset.id) ? list : [preset, ...list]));
    showToast(`⚡ Kampanje «${preset.title}» aktivert!`);
  }, [showToast]);

  const handleShipOrder = useCallback(
    (orderId, tracking) => {
      setOrders((list) =>
        list.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: 'sent',
                trackingNumber: tracking,
                timeline: [...o.timeline, { at: 'Nå', text: `Sendt med Posten (${tracking})` }],
              }
            : o
        )
      );
      showToast(`📦 Ordre #${orderId} merket som sendt!`);
    },
    [showToast]
  );

  const handleToggleTask = useCallback((id) => {
    setTasks((list) => list.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  }, []);

  const handleAppQuickBuy = useCallback(
    (productId) => {
      setTab('store');
      setTimeout(() => handleAddToCart(productId), 150);
    },
    [handleAddToCart]
  );

  // Move virtual cursor to a [data-tour="..."] element, ripple, and click it!
  const moveAndClick = useCallback(async (tourSelector, runId, delayAfter = 1400) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    await wait(220);
    if (runIdRef.current !== runId) return false;
    const el = document.querySelector(`[data-tour="${tourSelector}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await wait(320);
      if (runIdRef.current !== runId) return false;
      const rect = el.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      setCursorVisible(true);
      setCursorPos({ x, y });
      await wait(700);
      if (runIdRef.current !== runId) return false;
      const rid = Date.now() + Math.random();
      setRipples((prev) => [...prev, { id: rid, x, y }]);
      setTimeout(() => setRipples((prev) => prev.filter((r) => r.id !== rid)), 600);
      el.click();
    }
    await wait(delayAfter);
    return runIdRef.current === runId;
  }, []);

  const runScenario = useCallback(
    async (scenarioName) => {
      const runId = ++runIdRef.current;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const alive = () => runIdRef.current === runId;

      setActiveScenario(scenarioName);
      setPlaying(true);

      const step = async (caption, fn, pauseMs = 1700) => {
        if (!alive()) return false;
        setCaptionKey(caption);
        if (fn) await fn();
        if (!alive()) return false;
        await wait(pauseMs);
        return alive();
      };

      const doStoreScenario = async () => {
        setTab('store');
        setCart({});
        setCartOpen(false);
        setOrderPlaced(null);
        setAppliedCode('');
        setCodeInput('');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (!(await step('shopBanner', null, 3400))) return false;
        if (!(await step('shopAdd1', () => moveAndClick('add-universalstein', runId, 1600), 1600))) return false;
        setCartOpen(false);
        await wait(650);
        if (!(await step('shopAdd2', () => moveAndClick('add-startsett', runId, 1600), 1800))) return false;
        // Type VELKOMMEN10 letter-by-letter so viewer can read it clearly
        const codeStr = 'VELKOMMEN10';
        for (let i = 1; i <= codeStr.length; i += 1) {
          if (!alive()) return false;
          setCodeInput(codeStr.slice(0, i));
          await wait(95);
        }
        await wait(450);
        if (!(await step('shopCode', () => moveAndClick('apply-code', runId, 1800), 2000))) return false;
        if (!(await step('shopCheckout', () => moveAndClick('checkout-submit', runId, 2400), 2600))) return false;
        setCartOpen(false);
        return alive();
      };

      const doAnalyticsScenario = async () => {
        setTab('admin');
        setAdminSub('overview');
        setSelectedOrderId(null);
        setSelectedCustomerId(null);
        setPeriod('30d');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (!(await step('adminOverview', null, 3800))) return false;
        if (!(await step('adminRange', () => moveAndClick('period-7d', runId, 2000), 1800))) return false;
        if (!(await moveAndClick('period-90d', runId, 2200))) return false;
        if (!(await moveAndClick('period-30d', runId, 1600))) return false;
        if (!(await step('adminHeatmap', () => moveAndClick('heatmap-card', runId, 2200), 2800))) return false;
        return alive();
      };

      const doDiscountsScenario = async () => {
        setTab('admin');
        setAdminSub('discounts');
        setSelectedOrderId(null);
        setSelectedCustomerId(null);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (!(await step('adminDiscounts', null, 3400))) return false;
        if (!(await step('adminToggle', () => moveAndClick('preset-weekend', runId, 2200), 2600))) return false;
        return alive();
      };

      const doOrdersCustomersScenario = async () => {
        setTab('admin');
        setAdminSub('orders');
        setSelectedOrderId(null);
        setSelectedCustomerId(null);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (!(await step('adminOrders', () => moveAndClick('first-order-row', runId, 2200), 2000))) return false;
        if (!(await step('adminShip', () => moveAndClick('mark-sent-btn', runId, 1800), 1600))) return false;
        if (!(await moveAndClick('packing-slip-btn', runId, 2400))) return false;
        setSelectedOrderId(null);
        await wait(600);
        if (!(await step('adminCustomers', () => moveAndClick('admin-nav-customers', runId, 1800), 1600))) return false;
        if (!(await moveAndClick('first-customer-row', runId, 3000))) return false;
        setSelectedCustomerId(null);
        return alive();
      };

      const doSynergyScenario = async () => {
        setTab('synergy');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (!(await step('synergyIntro', null, 3200))) return false;
        if (!(await step('synergyCheck', () => moveAndClick('app-task-t2', runId, 1400), 1200))) return false;
        if (!(await moveAndClick('app-task-t3', runId, 1600))) return false;
        if (!(await moveAndClick('app-task-t4', runId, 1800))) return false;
        if (!(await step('synergyDone', () => moveAndClick('app-buy-btn', runId, 2200), 2400))) return false;
        setCartOpen(false);
        return alive();
      };

      if (scenarioName === 'full') {
        setTitleCard({
          eyebrow: 'Vaskmedmeg 2.0 • Komplett Plattform',
          title: 'Nettbutikk, Web Admin & Mobilapp i én løsning',
          subtitle: 'Bygget spesielt for @vaskmedmeg — med Shopify+ statistikk, Happy Hour, rabattkoder, Vipps/Klarna og direkte app-integrasjon.',
          pills: ['🛍️ Nettbutikk + Happy Hour', '📊 Shopify+ Statistikk', '⚡ Rabattkoder', '📱 Mobilapp-synk'],
        });
        await wait(3800);
        if (!alive()) return;
        setTitleCard(null);
        if (!(await step('intro', () => setTab('store'), 2200))) return;
        if (!(await doStoreScenario())) return;
        if (!(await doAnalyticsScenario())) return;
        if (!(await doDiscountsScenario())) return;
        if (!(await doOrdersCustomersScenario())) return;
        if (!(await doSynergyScenario())) return;
        setCaptionKey('');
        setCursorVisible(false);
        setTitleCard({
          eyebrow: 'Klar til bruk i dag',
          title: 'Én plattform. Null Shopify-abonnement.',
          subtitle: 'Full kontroll på nettbutikk, statistikk, kampanjer, ordrer, kunder, nyhetsbrev og mobilapp.',
          pills: ['✓ Vipps, Kort & Klarna', '✓ Posten / Bring sporing', '✓ Live Happy Hour', '✓ 100% tilpasset Vaskmedmeg'],
        });
        await wait(4400);
        if (!alive()) return;
        setTitleCard(null);
      } else if (scenarioName === 's1') {
        await doStoreScenario();
      } else if (scenarioName === 's2') {
        await doAnalyticsScenario();
      } else if (scenarioName === 's3') {
        await doDiscountsScenario();
      } else if (scenarioName === 's4') {
        await doOrdersCustomersScenario();
      } else if (scenarioName === 's5') {
        await doSynergyScenario();
      }

      if (alive()) {
        setPlaying(false);
        setCursorVisible(false);
        window.__PROTO_DONE__ = true;
      }
    },
    [moveAndClick]
  );

  useEffect(() => {
    if (initialScene) {
      runScenario(initialScene);
    } else if (videoMode) {
      runScenario('full');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={`proto-app ${videoMode ? 'video-mode' : ''}`}>
      <header className="proto-chrome">
        <div className="proto-brand">
          <img src="/logo.png" alt="Vaskmedmeg" />
          <div>
            <strong>Vaskmedmeg</strong>
            <small>{text.brandSub}</small>
          </div>
        </div>

        <nav className="proto-tabs">
          <button className={`proto-tab ${tab === 'store' ? 'active' : ''}`} onClick={() => setTab('store')}>
            <ShoppingBag size={15} /> {text.tabs.store}
          </button>
          <button className={`proto-tab ${tab === 'admin' ? 'active' : ''}`} onClick={() => setTab('admin')}>
            <BarChart3 size={15} /> {text.tabs.admin}
          </button>
          <button className={`proto-tab ${tab === 'synergy' ? 'active' : ''}`} onClick={() => setTab('synergy')}>
            <Smartphone size={15} /> {text.tabs.synergy}
          </button>
        </nav>

        <div className="proto-chrome-right">
          {!videoMode && (
            <>
              <button className="pill-btn" onClick={() => setLang((l) => (l === 'no' ? 'ro' : 'no'))}>
                {lang === 'no' ? '🇳🇴 NO' : '🇷🇴 RO'}
              </button>
              <button className="pill-btn" onClick={resetAll}>
                <RotateCcw size={13} /> {text.scenarios.reset}
              </button>
            </>
          )}
        </div>
      </header>

      <main className="proto-stage" key={`${tab}-${adminSub}`}>
        {tab === 'store' && (
          <StorefrontView
            happyHourActive={happyHourActive}
            freeShippingThreshold={freeShippingThreshold}
            shippingFee={79}
            cart={cart}
            cartOpen={cartOpen}
            setCartOpen={setCartOpen}
            appliedCode={appliedCode}
            codeInput={codeInput}
            setCodeInput={setCodeInput}
            onAddToCart={handleAddToCart}
            onUpdateQty={handleUpdateQty}
            onApplyCode={handleApplyCode}
            onRemoveCode={() => setAppliedCode('')}
            onCheckout={handleCheckout}
            orderPlaced={orderPlaced}
          />
        )}

        {tab === 'admin' && (
          <AdminView
            subPage={adminSub}
            setSubPage={setAdminSub}
            period={period}
            setPeriod={setPeriod}
            discounts={discounts}
            onToggleDiscount={handleToggleDiscount}
            onAddPresetDiscount={handleAddPresetDiscount}
            freeShippingThreshold={freeShippingThreshold}
            setFreeShippingThreshold={setFreeShippingThreshold}
            orders={orders}
            selectedOrderId={selectedOrderId}
            setSelectedOrderId={setSelectedOrderId}
            onShipOrder={handleShipOrder}
            customers={customers}
            selectedCustomerId={selectedCustomerId}
            setSelectedCustomerId={setSelectedCustomerId}
          />
        )}

        {tab === 'synergy' && (
          <AppSynergyView tasks={tasks} onToggleTask={handleToggleTask} onQuickBuy={handleAppQuickBuy} />
        )}
      </main>

      {toast && (
        <div className="toast-notif">
          <Bell size={16} color="var(--teal)" />
          <span>{toast}</span>
        </div>
      )}

      {captionKey && text.captions[captionKey] && (
        <div className="caption-banner">{text.captions[captionKey]}</div>
      )}

      {!videoMode && (
        <div className="scenario-bar">
          <button
            className={`scenario-chip ${playing ? 'active' : ''}`}
            onClick={() => {
              if (playing) {
                runIdRef.current += 1;
                setPlaying(false);
                setCursorVisible(false);
              } else {
                runScenario('full');
              }
            }}
          >
            {playing ? <Pause size={13} style={{ verticalAlign: -2 }} /> : <Play size={13} style={{ verticalAlign: -2 }} />}{' '}
            {playing ? text.scenarios.pause : text.scenarios.autoplay}
          </button>

          {(['s1', 's2', 's3', 's4', 's5']).map((s) => (
            <button
              key={s}
              className={`scenario-chip ${activeScenario === s ? 'active' : ''}`}
              onClick={() => runScenario(s)}
            >
              {text.scenarios[s]}
            </button>
          ))}

          <button
            className={`scenario-chip ${activeScenario === 'free' ? 'active' : ''}`}
            onClick={() => {
              runIdRef.current += 1;
              setPlaying(false);
              setCursorVisible(false);
              setCaptionKey('');
              setActiveScenario('free');
            }}
          >
            <Hand size={13} style={{ verticalAlign: -2 }} /> {text.scenarios.free}
          </button>
        </div>
      )}

      {titleCard && (
        <div className="title-card-overlay">
          <div className="title-card-box">
            <img src="/logo.png" alt="Vaskmedmeg" />
            <div>
              <span className="eyebrow">{titleCard.eyebrow}</span>
            </div>
            <h1>{titleCard.title}</h1>
            <p>{titleCard.subtitle}</p>
            <div className="title-card-pills">
              {titleCard.pills.map((p) => (
                <span key={p}>{p}</span>
              ))}
            </div>
          </div>
        </div>
      )}

      <VirtualCursor pos={cursorPos} visible={cursorVisible} />
      {ripples.map((r) => (
        <div key={r.id} className="cursor-ripple" style={{ left: r.x, top: r.y }} />
      ))}
    </div>
  );
}
