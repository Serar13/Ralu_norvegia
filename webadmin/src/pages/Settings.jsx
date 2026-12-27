import { useEffect, useState } from 'react';
import { getSiteSettings, saveSiteSettings, getPrivateConfig, savePrivateConfig } from '../lib/api.js';
import { Save, Refresh } from '../components/Icons.jsx';

export default function Settings() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [settings, setSettings] = useState({});
  const [privateConfig, setPrivateConfig] = useState({ stripeSecretKey: '', stripeWebhookSecret: '' });

  async function load() {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const [data, priv] = await Promise.all([
        getSiteSettings(),
        getPrivateConfig()
      ]);
      setSettings(data);
      setPrivateConfig(priv);
    } catch (e) {
      setError(e.message ?? 'Kunne ikke laste inn innstillinger.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await Promise.all([
        saveSiteSettings(settings),
        savePrivateConfig(privateConfig)
      ]);
      setSuccess('Innstillingene ble lagret med suksess!');
    } catch (e) {
      setError(e.message ?? 'Kunne ikke lagre innstillinger.');
    } finally {
      setBusy(false);
    }
  }

  const update = (key, isCheckbox = false) => (event) => {
    const value = isCheckbox ? event.target.checked : event.target.value;
    setSettings((current) => ({ ...current, [key]: value }));
  };

  const updatePrivate = (key) => (event) => {
    const value = event.target.value;
    setPrivateConfig((current) => ({ ...current, [key]: value }));
  };

  if (loading) {
    return (
      <div className="card loading-stage">
        <p>Laster innstillinger...</p>
      </div>
    );
  }

  return (
    <div className="settings-page">
      <div className="page-actions" style={{ marginBottom: 20 }}>
        <h2>Nettstedsinnstillinger</h2>
        <div className="btn-group">
          <button type="button" className="btn btn-ghost" onClick={load} disabled={busy}>
            <Refresh width={16} height={16} /> Oppdater
          </button>
        </div>
      </div>

      {error && <div className="alert error">{error}</div>}
      {success && <div className="alert success">{success}</div>}

      <form onSubmit={handleSubmit} className="settings-form">
        {/* Company Settings */}
        <section className="settings-section card">
          <h3>Firmadetaljer</h3>
          <div className="grid-2">
            <div className="field">
              <label>Firmanavn / Merkevare</label>
              <input value={settings.companyName ?? ''} onChange={update('companyName')} required />
            </div>
            <div className="field">
              <label>Juridisk navn</label>
              <input value={settings.legalName ?? ''} onChange={update('legalName')} required />
            </div>
            <div className="field">
              <label>Organisasjonsnummer</label>
              <input value={settings.orgNr ?? ''} onChange={update('orgNr')} required />
            </div>
            <div className="field">
              <label>Tjenesteområde</label>
              <input value={settings.area ?? ''} onChange={update('area')} required />
            </div>
          </div>
        </section>

        {/* Hero Section settings */}
        <section className="settings-section card">
          <h3>Hovedbanner (Hero)</h3>
          <div className="field">
            <label>Overskrift (Hero Title)</label>
            <input value={settings.heroTitle ?? ''} onChange={update('heroTitle')} required />
          </div>
          <div className="field">
            <label>Undertittel / Beskrivelse (Hero Lead)</label>
            <textarea value={settings.heroLead ?? ''} onChange={update('heroLead')} rows={3} required />
          </div>
          <div className="grid-2">
            <div className="field">
              <label>Primærknapp tekst</label>
              <input value={settings.heroCta ?? ''} onChange={update('heroCta')} />
            </div>
            <div className="field">
              <label>Sekundærknapp tekst</label>
              <input value={settings.heroSecondaryCta ?? ''} onChange={update('heroSecondaryCta')} />
            </div>
          </div>
          <div className="field">
            <label>Bakgrunnsbilde URL</label>
            <input value={settings.heroImage ?? ''} onChange={update('heroImage')} />
          </div>
        </section>

        {/* Contact and Socials Settings */}
        <section className="settings-section card">
          <h3>Kontakt & Sosiale Medier</h3>
          <div className="grid-2">
            <div className="field">
              <label>E-postadresse</label>
              <input type="email" value={settings.email ?? ''} onChange={update('email')} required />
            </div>
            <div className="field">
              <label>Telefonnummer</label>
              <input value={settings.phone ?? ''} onChange={update('phone')} required />
            </div>
            <div className="field">
              <label>Fysisk adresse</label>
              <input value={settings.address ?? ''} onChange={update('address')} />
            </div>
            <div className="field">
              <label>Instagram URL</label>
              <input value={settings.instagram ?? ''} onChange={update('instagram')} />
            </div>
            <div className="field">
              <label>Facebook URL</label>
              <input value={settings.facebook ?? ''} onChange={update('facebook')} />
            </div>
          </div>
        </section>

        {/* Payment Gateway Settings */}
        <section className="settings-section card">
          <h3>Betalingsmåter (Norge)</h3>
          <div className="checkbox-field" style={{ marginBottom: 15 }}>
            <input type="checkbox" id="vipps" checked={Boolean(settings.vippsEnabled)} onChange={update('vippsEnabled', true)} />
            <label htmlFor="vipps">Aktiver Vipps MobilePay checkout</label>
          </div>
          <hr />
          <div className="checkbox-field" style={{ margin: '15px 0' }}>
            <input type="checkbox" id="stripe" checked={Boolean(settings.stripeEnabled)} onChange={update('stripeEnabled', true)} />
            <label htmlFor="stripe">Aktiver Stripe kortbetaling</label>
          </div>
          {settings.stripeEnabled && (
            <>
              <div className="field">
                <label>Stripe Publishable Key (Offentlig nøkkel)</label>
                <input value={settings.stripePublicKey ?? ''} onChange={update('stripePublicKey')} placeholder="pk_live_..." />
              </div>
              <div className="field">
                <label>Stripe Secret Key (Privat nøkkel - Skjult)</label>
                <input type="password" value={privateConfig.stripeSecretKey ?? ''} onChange={updatePrivate('stripeSecretKey')} placeholder="sk_live_..." />
              </div>
              <div className="field">
                <label>Stripe Webhook Secret (Webhook signeringsnøkkel - Skjult)</label>
                <input type="password" value={privateConfig.stripeWebhookSecret ?? ''} onChange={updatePrivate('stripeWebhookSecret')} placeholder="whsec_..." />
              </div>
            </>
          )}
          <hr />
          <div className="checkbox-field" style={{ margin: '15px 0' }}>
            <input type="checkbox" id="bank" checked={Boolean(settings.bankTransferEnabled)} onChange={update('bankTransferEnabled', true)} />
            <label htmlFor="bank">Aktiver Manuell Bankoverføring (Faktura)</label>
          </div>
          {settings.bankTransferEnabled && (
            <div className="field">
              <label>Bankkontonummer for innbetaling</label>
              <input value={settings.bankAccount ?? ''} onChange={update('bankAccount')} placeholder="XXXX.XX.XXXXX" />
            </div>
          )}
        </section>

        {/* Analytics Settings */}
        <section className="settings-section card">
          <h3>Sporing & Sporingskoder (Analytics / Ads)</h3>
          <div className="grid-2">
            <div className="field">
              <label>Google Analytics 4 Measurement ID</label>
              <input value={settings.ga4MeasurementId ?? ''} onChange={update('ga4MeasurementId')} placeholder="G-XXXXXXXXXX" />
            </div>
            <div className="field">
              <label>Google Tag Manager ID</label>
              <input value={settings.gtmId ?? ''} onChange={update('gtmId')} placeholder="GTM-XXXXXXX" />
            </div>
            <div className="field">
              <label>Google Ads Conversion Label</label>
              <input value={settings.googleAdsLabel ?? ''} onChange={update('googleAdsLabel')} />
            </div>
          </div>
        </section>

        {/* About Raluca Settings */}
        <section className="settings-section card">
          <h3>Om meg (Ralucas bio)</h3>
          <div className="field">
            <label>Overskrift (About Title)</label>
            <input value={settings.aboutTitle ?? ''} onChange={update('aboutTitle')} required />
          </div>
          <div className="field">
            <label>Bilde URL</label>
            <input value={settings.aboutImage ?? ''} onChange={update('aboutImage')} />
          </div>
          <div className="field">
            <label>Biografi (skriv avsnitt med linjeskift)</label>
            <textarea value={settings.aboutParagraphs ?? ''} onChange={update('aboutParagraphs')} rows={6} required />
          </div>
        </section>

        <div className="form-actions" style={{ marginTop: 25 }}>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <Save width={18} height={18} /> {busy ? 'Lagrer innstillinger...' : 'Lagre innstillinger'}
          </button>
        </div>
      </form>
    </div>
  );
}
