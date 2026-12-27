import React from 'react';
import { Check, Flame, Sparkles, ShoppingBag, ArrowRight } from 'lucide-react';
import { PRODUCTS } from '../data.js';

export default function AppSynergyView({ tasks, onToggleTask, onQuickBuy }) {
  const doneCount = tasks.filter((t) => t.done).length;
  const pct = Math.round((doneCount / tasks.length) * 100);
  const universalstein = PRODUCTS[0];

  return (
    <div className="synergy-grid">
      <div className="phone-frame">
        <div className="phone-screen">
          <div className="phone-top">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', opacity: 0.9 }}>
              <span>Vaskmedmeg App</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700 }}>
                <Flame size={14} /> {14 + (doneCount > 1 ? 1 : 0)} dager
              </span>
            </div>
            <h3 style={{ margin: '10px 0 4px', fontFamily: 'Lora, serif', fontSize: '1.25rem' }}>
              Uke 2 — Kjøkken
            </h3>
            <div style={{ fontSize: '0.8rem', opacity: 0.92 }}>{doneCount} av {tasks.length} oppgaver fullført ({pct}%)</div>
            <div className="shipping-track" style={{ background: 'rgba(255,255,255,0.28)', marginTop: 8 }}>
              <div className="shipping-fill" style={{ width: `${pct}%`, background: '#fff' }} />
            </div>
          </div>

          <div style={{ padding: 14, display: 'flex', flexDirection: 'column', flex: 1 }}>
            {tasks.map((t) => (
              <div
                key={t.id}
                className={`phone-task ${t.done ? 'done' : ''}`}
                data-tour={`app-task-${t.id}`}
                onClick={() => onToggleTask(t.id)}
              >
                <div className="phone-check">{t.done && <Check size={14} />}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: '0.86rem', fontWeight: 600, textDecoration: t.done ? 'line-through' : 'none' }}>
                    {t.title}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>{t.room}</div>
                </div>
              </div>
            ))}

            <div className="smart-rec-card" data-tour="app-smart-rec">
              <img src={universalstein.image} alt="" style={{ width: 46, height: 46, objectFit: 'contain' }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--teal)', textTransform: 'uppercase' }}>
                  ✨ Anbefalt for kjøkkenet
                </div>
                <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>{universalstein.title}</div>
                <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>239 kr (Happy Hour -20%)</div>
              </div>
              <button className="btn btn-mint btn-sm" data-tour="app-buy-btn" onClick={() => onQuickBuy(universalstein.id)}>
                Kjøp
              </button>
            </div>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="card">
          <span className="eyebrow" style={{ marginBottom: 10 }}>
            <Sparkles size={13} /> Det Shopify ikke kan gjøre
          </span>
          <h2 style={{ fontFamily: 'Lora, serif', fontSize: '1.65rem', margin: '0 0 8px' }}>
            Mobilapp + Nettbutikk i én felles plattform
          </h2>
          <p style={{ color: 'var(--ink-soft)', margin: '0 0 18px', lineHeight: 1.55 }}>
            I stedet for å betale for Shopify og ha appen helt separat, kobles alt sammen i sanntid.
            Når en bruker gjør kjøkkenrutinen i appen, vet systemet automatisk hvilke produkter som passer best.
          </p>

          <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: 0 }}>
            <div className="kpi-card">
              <div className="kpi-label">App-brukere som handler</div>
              <div className="kpi-value">38%</div>
              <span className="delta-up">▲ 2,4× høyere LTV</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Snitt-streak kjøpere</div>
              <div className="kpi-value">12 dager</div>
              <span className="delta-up">● Live synk</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Månedlig plattformkostnad</div>
              <div className="kpi-value">~0 kr</div>
              <span className="delta-up">Ingen Shopify-avgift</span>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-title-row">
            <h3>Live aktivitet fra mobilappen</h3>
            <span className="live-pill"><span className="pulse-dot" /> Synkronisert</span>
          </div>
          <div className="insight-list">
            <div className="insight-item">
              <strong>Ingrid Solberg</strong> fullførte <strong>{doneCount}/{tasks.length}</strong> kjøkkenoppgaver i appen nå nettopp.
            </div>
            <div className="insight-item">
              <strong>Smart produktanbefaling utløst:</strong> <em>Universalstein Original</em> vist direkte i app-kortet med Happy Hour-pris.
            </div>
            <div className="insight-item" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span>Klikk «Kjøp» i telefonen for å legge rett i nettbutikkens handlekurv</span>
              <ArrowRight size={16} color="var(--teal)" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
