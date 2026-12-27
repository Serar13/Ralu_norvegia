import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../context/I18nContext.jsx';
import { newsletterApi as liveNewsletterApi } from '../lib/newsletter.js';
import { newsletterMessages, newsletterError } from '../lib/newsletterI18n.js';
import { Plus, Save, Refresh, Eye, Mail, X, Trash, Check } from '../components/Icons.jsx';

const blank = () => ({ subject: '', preheader: '', body: '', ctaLabel: '', ctaUrl: '', status: 'draft' });
const fields = ['subject', 'preheader', 'body', 'ctaLabel', 'ctaUrl'];
const fingerprint = (value) => JSON.stringify(fields.map((key) => value?.[key] || ''));

function Dialog({ title, children, onClose, closeLabel }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} className="newsletter-dialog" aria-labelledby="newsletter-dialog-title" onCancel={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <header><h2 id="newsletter-dialog-title">{title}</h2><button className="icon-btn" type="button" title={closeLabel} aria-label={closeLabel} onClick={onClose}><X /></button></header>
    {children}
  </dialog>;
}

export default function Newsletter({ newsletterApi = liveNewsletterApi }) {
  const { language, locale } = useI18n();
  const m = newsletterMessages[language] || newsletterMessages.no;
  const [data, setData] = useState(null);
  const [config, setConfig] = useState({});
  const [tab, setTab] = useState('campaigns');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [draft, setDraft] = useState(blank);
  const [saved, setSaved] = useState(null);
  const [dialog, setDialog] = useState(null);
  const dirty = fingerprint(draft) !== fingerprint(saved);
  const editable = draft.status === 'draft';
  const ready = !!data?.connection?.ready;
  const tested = saved?.id && saved.testedVersion === saved.version && !dirty;
  const formatDate = (date) => date ? new Date(date).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : '-';

  async function load(cursor = '') {
    const result = await newsletterApi(`/dashboard${cursor ? `?cursor=${cursor}` : ''}`);
    setData(result);
    setConfig(result.config);
    return result;
  }
  useEffect(() => {
    let active = true;
    newsletterApi('/dashboard').then((result) => { if (active) { setData(result); setConfig(result.config); } })
      .catch((e) => { if (active) setError(e.code || 'network'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function run(action) {
    if (busy) return;
    setBusy(true); setError(''); setSuccess('');
    try { await action(); } catch (e) { setError(e.code || 'network'); }
    finally { setBusy(false); }
  }
  async function saveDraft() {
    const result = await newsletterApi('/campaigns', { ...draft, id: saved?.id, version: saved?.version });
    setDraft(result); setSaved(result);
    return result;
  }
  async function refreshDraft(id) {
    const result = await load();
    const current = result.campaigns.find((c) => c.id === id);
    if (current) { setDraft(current); setSaved(current); }
  }
  function selectDraft(value) {
    if (dirty && !window.confirm(m.unsaved)) return;
    setDraft(value || blank()); setSaved(value || null); setSuccess(''); setError('');
  }
  const change = (key) => (e) => setDraft((old) => ({ ...old, [key]: e.target.value }));

  if (loading) return <p role="status">{m.loading}</p>;
  return <div className="newsletter-admin" aria-busy={busy}>
    <div className="newsletter-page-head"><div><span className={`newsletter-connection ${ready ? 'is-ready' : ''}`}>{ready ? <Check width={16} /> : <Mail width={16} />}{ready ? m.connected : m.settings}</span></div><button className="btn btn-ghost" disabled={busy} onClick={() => run(() => load())}><Refresh width={16} />{m.refresh}</button></div>
    {error && <div className="alert error" role="alert">{newsletterError(error, m)}</div>}
    {success && <div className="alert success" role="status">{success}</div>}
    {!data ? <button className="btn btn-primary" onClick={() => run(() => load())}>{m.refresh}</button> : <>
      {!ready && <div className="newsletter-setup-notice" role="status">{m.notReady}<button className="btn btn-ghost btn-sm" onClick={() => setTab('settings')}>{m.settings}</button></div>}
      <div className="newsletter-counts">{['active', 'pending', 'unsubscribed'].map((status) => <div key={status}><span>{m[status]}</span><strong>{data.counts[status]}</strong></div>)}</div>
      <div className="tabs newsletter-tabs" role="tablist">{['campaigns', 'subscribers', 'settings'].map((value) => <button key={value} role="tab" aria-selected={tab === value} className={`tab ${tab === value ? 'active' : ''}`} onClick={() => setTab(value)}>{m[value]}</button>)}</div>

      {tab === 'campaigns' && <div className="newsletter-workspace">
        <section className="newsletter-campaign-list" aria-label={m.campaigns}>
          <button className="btn btn-primary" disabled={busy} onClick={() => selectDraft(null)}><Plus width={17} />{m.newCampaign}</button>
          {!data.campaigns.length && <p className="newsletter-empty">{m.empty}</p>}
          {data.campaigns.map((c) => <button type="button" key={c.id} disabled={busy} onClick={() => selectDraft(c)} className={`newsletter-campaign-row ${saved?.id === c.id ? 'selected' : ''}`}>
            <strong>{c.subject}</strong><span>{m[c.status] || c.status}</span><small>{formatDate(c.updatedAt)}</small>
          </button>)}
        </section>
        <section className="newsletter-editor" aria-label={m.newCampaign}>
          <div className="newsletter-editor-heading"><h2>{saved ? m[draft.status] || draft.status : m.newCampaign}</h2><span className="badge">{dirty ? m.changed : tested ? m.testedVersion : m.readyToTest}</span></div>
          <form onSubmit={(e) => { e.preventDefault(); run(async () => { await saveDraft(); await load(); setSuccess(m.saved); }); }}>
            <fieldset disabled={busy || !editable}>
              <label className="field">{m.subject}<input className="input" value={draft.subject} onChange={change('subject')} maxLength={150} required /></label>
              <label className="field">{m.preheader}<input className="input" value={draft.preheader} onChange={change('preheader')} maxLength={200} /></label>
              <label className="field">{m.body}<textarea className="input newsletter-message" value={draft.body} onChange={change('body')} maxLength={20000} rows={11} required /></label>
              <div className="form-grid"><label className="field">{m.ctaLabel}<input className="input" value={draft.ctaLabel} onChange={change('ctaLabel')} maxLength={80} required={!!draft.ctaUrl} /></label><label className="field">{m.ctaUrl}<input className="input" type="url" pattern="https://.*" value={draft.ctaUrl} onChange={change('ctaUrl')} maxLength={1000} placeholder="https://" /></label></div>
            </fieldset>
            <div className="newsletter-actions">
              {editable && <button className="btn btn-primary" type="submit" disabled={busy || !draft.subject.trim() || !draft.body.trim()}><Save width={16} />{m.save}</button>}
              <button className="btn btn-ghost" type="button" onClick={() => setDialog({ type: 'preview' })}><Eye width={16} />{m.preview}</button>
              {editable && <button className="btn btn-ghost" type="button" disabled={busy || !ready || !draft.subject.trim() || !draft.body.trim()} onClick={() => run(async () => {
                const current = dirty || !saved?.id ? await saveDraft() : saved;
                await newsletterApi(`/campaigns/${current.id}/test`, { version: current.version });
                await refreshDraft(current.id); setSuccess(m.tested);
              })}><Mail width={16} />{m.test}</button>}
              {editable && <button className="btn btn-primary" type="button" disabled={busy || !ready || !tested || !data.counts.active} onClick={() => setDialog({ type: 'send' })}><Mail width={16} />{m.send}</button>}
            </div>
          </form>
          {saved?.providerId > 0 && <div className="newsletter-report">
            <div className="newsletter-actions"><button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run(async () => { await newsletterApi(`/campaigns/${saved.id}/report`, {}); await refreshDraft(saved.id); })}><Refresh width={15} />{m.report}</button><a className="btn btn-ghost btn-sm" href="https://app.brevo.com/campaigns" target="_blank" rel="noopener noreferrer">{m.openBrevo}</a></div>
            {draft.stats && <dl className="newsletter-report-stats">{['sent', 'delivered', 'uniqueViews', 'uniqueClicks', 'unsubscriptions'].map((key) => <div key={key}><dt>{m[key]}</dt><dd>{draft.stats[key]}</dd></div>)}</dl>}
          </div>}
          <p className="newsletter-quota">{m.quota}</p>
        </section>
      </div>}

      {tab === 'subscribers' && <section>
        <div className="newsletter-actions newsletter-subscriber-actions">
          <button className="btn btn-ghost" disabled={busy || !ready} onClick={() => run(async () => { setData(await newsletterApi('/sync', {})); setSuccess(m.synced); })}><Refresh width={16} />{m.sync}</button>
          <button className="btn btn-ghost" disabled={busy || !ready || !data.counts.pending} onClick={() => run(async () => { const result = await newsletterApi('/confirmations', {}); await load(); setSuccess(`${m.confirmationSent} ${result.requested}`); })}><Mail width={16} />{m.confirmations}</button>
        </div>
        <div className="table-wrap"><table className="table"><thead><tr><th>{m.email}</th><th>{m.status}</th><th>{m.date}</th><th>{m.source}</th><th></th></tr></thead><tbody>
          {data.subscribers.map((sub) => <tr key={sub.id}><td>{sub.email}</td><td><span className={`badge newsletter-status-${sub.status}`}>{m[sub.status]}</span></td><td>{formatDate(sub.createdAt)}</td><td>{sub.source}</td><td>{sub.status !== 'unsubscribed' && <button className="icon-btn" disabled={busy} title={m.unsubscribe} aria-label={`${m.unsubscribe}: ${sub.email}`} onClick={() => setDialog({ type: 'unsubscribe', sub })}><Trash width={16} /></button>}</td></tr>)}
          {!data.subscribers.length && <tr><td colSpan={5}>{m.noSubscribers}</td></tr>}
        </tbody></table></div>
        <div className="newsletter-actions"><button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run(() => load())}>{m.first}</button>{data.nextCursor && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run(() => load(data.nextCursor))}>{m.next}</button>}</div>
      </section>}

      {tab === 'settings' && <section className="newsletter-config">
        <div className="newsletter-secret-state"><span>{m.apiKey}</span><strong>{data.connection.keyAvailable ? m.present : m.missing}</strong><a className="btn btn-ghost btn-sm" href="https://app.brevo.com" target="_blank" rel="noopener noreferrer">{m.brevoAccount}</a></div>
        <form onSubmit={(e) => { e.preventDefault(); run(async () => { await newsletterApi('/config', config); await load(); setSuccess(m.configSaved); }); }}>
          <fieldset disabled={busy}><div className="form-grid">{['senderName', 'senderEmail', 'postalAddress', 'listId', 'templateId'].map((key) => <label className="field" key={key}>{m[key === 'postalAddress' ? 'address' : key]}<input className="input" type={key === 'senderEmail' ? 'email' : ['listId', 'templateId'].includes(key) ? 'number' : 'text'} min={1} step={1} maxLength={key === 'postalAddress' ? 300 : 100} value={config[key] || ''} required onChange={(e) => setConfig((old) => ({ ...old, [key]: e.target.value }))} /></label>)}</div></fieldset>
          <div className="newsletter-actions"><button className="btn btn-primary" disabled={busy} type="submit"><Save width={16} />{m.saveConfig}</button><button className="btn btn-ghost" disabled={busy || !data.connection.keyAvailable} type="button" onClick={() => run(async () => { await newsletterApi('/check', {}); await load(); setSuccess(m.verified); })}><Check width={16} />{m.check}</button></div>
        </form>
      </section>}
    </>}

    {dialog && <Dialog title={dialog.type === 'preview' ? m.preview : dialog.type === 'send' ? m.sendTitle : m.unsubscribeTitle} onClose={() => { if (!busy) setDialog(null); }} closeLabel={m.close}>
      {error && <div className="alert error" role="alert">{newsletterError(error, m)}</div>}
      {dialog.type === 'preview' ? <article className="newsletter-preview"><strong>Vaskmedmeg</strong><h2>{draft.subject || m.subject}</h2><p>{draft.body || m.body}</p>{draft.ctaLabel && draft.ctaUrl?.startsWith('https://') && <a className="btn btn-primary" href={draft.ctaUrl} target="_blank" rel="noopener noreferrer">{draft.ctaLabel}</a>}<footer>{config.senderName}<br />{config.postalAddress}<br /><span>{m.footer}</span><br />Sent with Brevo</footer></article> : <>
        <p>{dialog.type === 'send' ? `${m.sendBody} ${data.counts.active}` : dialog.sub.email}</p>
        {dialog.type === 'send' && <p className="newsletter-quota">{m.sendNote}</p>}
        <div className="newsletter-actions"><button className="btn btn-ghost" disabled={busy} onClick={() => setDialog(null)}>{m.cancel}</button><button className="btn btn-primary" disabled={busy} onClick={() => run(async () => {
          if (dialog.type === 'send') {
            await newsletterApi(`/campaigns/${saved.id}/send`, { version: saved.version, recipientCount: data.counts.active });
            await refreshDraft(saved.id); setSuccess(m.accepted);
          } else { await newsletterApi(`/subscribers/${dialog.sub.id}/unsubscribe`, {}); await load(); setSuccess(m.removed); }
          setDialog(null);
        })}>{dialog.type === 'send' ? m.send : m.unsubscribe}</button></div>
      </>}
    </Dialog>}
  </div>;
}
