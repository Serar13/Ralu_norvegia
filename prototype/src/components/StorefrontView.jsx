import React, { useEffect, useState } from 'react';
import { ShoppingBag, Sparkles, Tag, Check, X, Truck, ShieldCheck } from 'lucide-react';
import { PRODUCTS } from '../data.js';

function formatCountdown(sec) {
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export default function StorefrontView({
  happyHourActive,
  freeShippingThreshold,
  shippingFee,
  cart,
  cartOpen,
  setCartOpen,
  appliedCode,
  codeInput,
  setCodeInput,
  onAddToCart,
  onUpdateQty,
  onApplyCode,
  onRemoveCode,
  onCheckout,
  orderPlaced,
}) {
  const [secondsLeft, setSecondsLeft] = useState(5025); // 01:23:45
  const [payMethod, setPayMethod] = useState('vipps');

  useEffect(() => {
    const id = setInterval(() => setSecondsLeft((s) => (s > 0 ? s - 1 : 5025)), 1000);
    return () => clearInterval(id);
  }, []);

  const cartLines = Object.entries(cart)
    .filter(([, qty]) => qty > 0)
    .map(([id, qty]) => {
      const prod = PRODUCTS.find((p) => p.id === id);
      if (!prod) return null;
      const unitAfterHappy = happyHourActive ? Math.round(prod.price * 0.8) : prod.price;
      return { ...prod, qty, unitAfterHappy, lineGross: prod.price * qty, lineAfterHappy: unitAfterHappy * qty };
    })
    .filter(Boolean);

  const cartCount = cartLines.reduce((s, l) => s + l.qty, 0);
  const grossSubtotal = cartLines.reduce((s, l) => s + l.lineGross, 0);
  const happySavings = happyHourActive ? cartLines.reduce((s, l) => s + (l.lineGross - l.lineAfterHappy), 0) : 0;
  const afterHappy = grossSubtotal - happySavings;
  const codeSavings = appliedCode === 'VELKOMMEN10' ? Math.round(afterHappy * 0.1) : 0;
  const netSubtotal = afterHappy - codeSavings;
  const freeShippingReached = freeShippingThreshold > 0 && netSubtotal >= freeShippingThreshold;
  const shipping = cartLines.length === 0 ? 0 : freeShippingReached ? 0 : shippingFee;
  const grandTotal = netSubtotal + shipping;
  const remainingForFree = Math.max(0, freeShippingThreshold - netSubtotal);
  const shipPct = freeShippingThreshold > 0 ? Math.min(100, Math.round((netSubtotal / freeShippingThreshold) * 100)) : 100;

  return (
    <div>
      {happyHourActive && (
        <div className="happy-banner" data-tour="happy-banner">
          <div className="happy-banner-left">
            <span className="happy-pill">⚡ HAPPY HOUR -20%</span>
            <span>Fredags Happy Hour er aktiv! 20% automatisk rabatt på hele butikken.</span>
          </div>
          <span className="countdown-box">Slutter om {formatCountdown(secondsLeft)}</span>
        </div>
      )}

      <div className="store-header">
        <div className="store-logo">vaskmedmeg</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ fontSize: '0.84rem', color: 'var(--ink-soft)', fontWeight: 600 }}>Nettbutikk</span>
          <span style={{ fontSize: '0.84rem', color: 'var(--ink-soft)', fontWeight: 600 }}>Vaskeplan-app</span>
          <span style={{ fontSize: '0.84rem', color: 'var(--ink-soft)', fontWeight: 600 }}>Blogg</span>
          <button
            className="btn btn-mint btn-sm"
            data-tour="open-cart"
            onClick={() => setCartOpen(true)}
          >
            <ShoppingBag size={15} /> Handlekurv ({cartCount})
          </button>
        </div>
      </div>

      <section className="store-hero">
        <div>
          <span className="eyebrow">
            <Sparkles size={13} /> Effektivt renhold i hele Norge
          </span>
          <h1>Gjør husvasken enklere med favorittene fra @vaskmedmeg</h1>
          <p>
            Utvalgte rengjøringsprodukter, ukentlig vaskeplan i appen og lynrask levering med Posten/Bring.
            Betal trygt med Vipps, Kort eller Klarna.
          </p>
          <div style={{ display: 'flex', gap: 10 }}>
            <span className="pill-btn">✓ Fri frakt over {freeShippingThreshold} kr</span>
            <span className="pill-btn">✓ Vipps & Klarna</span>
          </div>
        </div>
        <img className="store-hero-img" src="/images/home-kitchen-v2.jpg" alt="Vaskmedmeg kjøkken" />
      </section>

      <div className="products-grid">
        {PRODUCTS.map((p) => {
          const discounted = happyHourActive ? Math.round(p.price * 0.8) : p.price;
          return (
            <article className="product-card" key={p.id}>
              <div className="product-media">
                <div className="product-badges">
                  {happyHourActive && <span className="promo-tag">⚡ HAPPY HOUR -20%</span>}
                  {p.badge && <span className="soft-tag">{p.badge}</span>}
                </div>
                <img src={p.image} alt={p.title} />
              </div>
              <div className="product-body">
                <h3>{p.title}</h3>
                <p>{p.subtitle}</p>
                <div className="product-foot">
                  <div>
                    <span className="price-now">{discounted} kr</span>
                    {happyHourActive && <span className="price-old">{p.price} kr</span>}
                  </div>
                  <button
                    className="btn btn-mint btn-sm"
                    data-tour={`add-${p.id}`}
                    onClick={() => onAddToCart(p.id)}
                  >
                    + Legg i kurv
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {cartOpen && (
        <div className="drawer-backdrop" onClick={() => setCartOpen(false)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <h2>Handlekurv ({cartCount})</h2>
              <button className="pill-btn" onClick={() => setCartOpen(false)}>
                <X size={15} />
              </button>
            </div>

            <div className="drawer-body">
              {orderPlaced ? (
                <div style={{ textAlign: 'center', padding: '36px 12px' }}>
                  <div style={{ fontSize: '3.2rem', marginBottom: 12 }}>🎉</div>
                  <h3 style={{ fontFamily: 'Lora, serif', fontSize: '1.5rem', margin: '0 0 8px' }}>
                    Tusen takk for bestillingen!
                  </h3>
                  <p style={{ color: 'var(--ink-soft)', fontSize: '0.9rem', marginBottom: 18 }}>
                    Ordre <strong>#{orderPlaced.id}</strong> på <strong>{orderPlaced.total} kr</strong> er bekreftet via{' '}
                    {orderPlaced.paymentMethod} og vises nå direkte i Web Admin!
                  </p>
                  <button className="btn btn-mint" onClick={() => setCartOpen(false)}>
                    Fortsett
                  </button>
                </div>
              ) : (
                <>
                  {freeShippingThreshold > 0 && (
                    <div className="shipping-bar-box" data-tour="shipping-bar">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Truck size={16} color="var(--teal)" />
                        {freeShippingReached ? (
                          <span>🎉 Du har fått <strong>fri frakt</strong>!</span>
                        ) : (
                          <span>Legg til <strong>{remainingForFree} kr</strong> til for fri frakt!</span>
                        )}
                      </div>
                      <div className="shipping-track">
                        <div className="shipping-fill" style={{ width: `${shipPct}%` }} />
                      </div>
                    </div>
                  )}

                  {cartLines.length === 0 ? (
                    <p style={{ color: 'var(--muted)', textAlign: 'center', marginTop: 32 }}>
                      Handlekurven er tom. Legg til produkter fra butikken!
                    </p>
                  ) : (
                    <>
                      {cartLines.map((line) => (
                        <div className="cart-row" key={line.id}>
                          <img src={line.image} alt={line.title} />
                          <div style={{ flex: 1 }}>
                            <strong style={{ fontSize: '0.88rem', display: 'block' }}>{line.title}</strong>
                            <span style={{ fontSize: '0.8rem', color: 'var(--teal)', fontWeight: 700 }}>
                              {line.unitAfterHappy} kr
                            </span>
                            {happyHourActive && (
                              <span className="price-old" style={{ fontSize: '0.75rem' }}>
                                {line.price} kr
                              </span>
                            )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <button className="pill-btn" onClick={() => onUpdateQty(line.id, line.qty - 1)}>−</button>
                            <strong style={{ minWidth: 16, textAlign: 'center' }}>{line.qty}</strong>
                            <button className="pill-btn" onClick={() => onUpdateQty(line.id, line.qty + 1)}>+</button>
                          </div>
                        </div>
                      ))}

                      <div className="code-row">
                        <input
                          data-tour="code-input"
                          placeholder="Rabattkode (f.eks. VELKOMMEN10)"
                          value={codeInput}
                          onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                        />
                        <button
                          className="btn btn-ghost btn-sm"
                          data-tour="apply-code"
                          onClick={() => onApplyCode(codeInput || 'VELKOMMEN10')}
                        >
                          <Tag size={14} /> Bruk
                        </button>
                      </div>

                      {appliedCode && (
                        <div className="code-chip">
                          <Check size={13} /> {appliedCode} (-10%)
                          <button
                            style={{ border: 0, background: 'transparent', cursor: 'pointer', padding: 0, color: 'inherit' }}
                            onClick={onRemoveCode}
                          >
                            <X size={13} />
                          </button>
                        </div>
                      )}

                      <div className="totals-box">
                        <div className="totals-line">
                          <span>Delsum</span>
                          <span>{grossSubtotal} kr</span>
                        </div>
                        {happySavings > 0 && (
                          <div className="totals-line discount">
                            <span>⚡ Fredags Happy Hour (-20%)</span>
                            <span>−{happySavings} kr</span>
                          </div>
                        )}
                        {codeSavings > 0 && (
                          <div className="totals-line discount">
                            <span>🏷️ Kode: {appliedCode} (-10%)</span>
                            <span>−{codeSavings} kr</span>
                          </div>
                        )}
                        <div className="totals-line">
                          <span>Frakt (Posten/Bring)</span>
                          <span>{shipping === 0 ? 'Gratis' : `${shipping} kr`}</span>
                        </div>
                        <div className="totals-line grand">
                          <span>Totalt (inkl. mva)</span>
                          <span>{grandTotal} kr</span>
                        </div>
                      </div>

                      <div className="pay-pills">
                        <button
                          type="button"
                          className={`pay-pill ${payMethod === 'vipps' ? 'selected' : ''}`}
                          onClick={() => setPayMethod('vipps')}
                        >
                          Vipps
                        </button>
                        <button
                          type="button"
                          className={`pay-pill ${payMethod === 'stripe' ? 'selected' : ''}`}
                          onClick={() => setPayMethod('stripe')}
                        >
                          Kort
                        </button>
                        <button
                          type="button"
                          className={`pay-pill ${payMethod === 'klarna' ? 'selected' : ''}`}
                          onClick={() => setPayMethod('klarna')}
                        >
                          Klarna
                        </button>
                      </div>

                      <p style={{ fontSize: '0.76rem', color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 5, margin: '0 0 12px' }}>
                        <ShieldCheck size={14} color="var(--teal)" /> Trygg betaling via Stripe Checkout (Vipps, Visa/Mastercard, Klarna).
                      </p>

                      <button
                        className="btn btn-mint"
                        style={{ width: '100%', padding: '12px 16px', fontSize: '0.92rem' }}
                        data-tour="checkout-submit"
                        onClick={() => onCheckout(grandTotal, payMethod === 'vipps' ? 'Vipps' : payMethod === 'klarna' ? 'Klarna' : 'Kort')}
                      >
                        Betal {grandTotal} kr med {payMethod === 'vipps' ? 'Vipps' : payMethod === 'klarna' ? 'Klarna' : 'Kort'}
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
