const { createHash } = require('node:crypto');

class NewsletterError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}
const fail = (code, status) => { throw new NewsletterError(code, status); };
const hash = (value) => createHash('sha256').update(value).digest('hex');
const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
function email(value) {
  if (typeof value !== 'string' || value.trim().length > 254) fail('invalid_email');
  const result = text(value, 255).toLowerCase();
  if (!result || result.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(result) || /[\r\n]/.test(result)) fail('invalid_email');
  return result;
}
function assertAdmin(token, profile) {
  const role = ['admin', 'superadmin'].includes(profile?.role) || profile?.isAdmin === true || profile?.admin === true;
  if (!token?.uid || token.newsletterAdmin !== true || !role) fail('newsletter_access_denied', 403);
}
function campaignInput(input) {
  const data = {
    subject: text(input.subject, 150), preheader: text(input.preheader, 200),
    body: text(input.body, 20000), ctaLabel: text(input.ctaLabel, 80), ctaUrl: text(input.ctaUrl, 1000),
  };
  if (!data.subject || !data.body || /[\r\n]/.test(data.subject)) fail('invalid_campaign');
  if (data.ctaUrl) {
    let url;
    try { url = new URL(data.ctaUrl); } catch { fail('invalid_url'); }
    if (url.protocol !== 'https:' || url.username || url.password) fail('invalid_url');
    if (!data.ctaLabel) fail('invalid_campaign');
  }
  return data;
}
const escape = (value = '') => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function renderEmail(campaign, config) {
  const body = escape(campaign.body).replace(/\n/g, '<br>');
  const cta = campaign.ctaUrl ? `<p><a style="display:inline-block;background:#194b3d;color:#fff;padding:14px 22px;text-decoration:none;border-radius:4px" href="${escape(campaign.ctaUrl)}">${escape(campaign.ctaLabel)}</a></p>` : '';
  return `<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f2f6f3;font-family:Arial,sans-serif;color:#23372e"><div style="display:none;max-height:0;overflow:hidden">${escape(campaign.preheader)}</div><table role="presentation" width="100%"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" style="max-width:600px;background:white"><tr><td style="padding:32px"><a href="https://ralunorvegia.web.app" style="font-size:22px;color:#194b3d;text-decoration:none;font-weight:bold">Vaskmedmeg</a><h1 style="font-size:28px;line-height:1.3">${escape(campaign.subject)}</h1><p style="font-size:16px;line-height:1.7">${body}</p>${cta}<hr style="border:0;border-top:1px solid #dfe7e1;margin-top:32px"><p style="font-size:12px;line-height:1.7;color:#526559">${escape(config.senderName)}<br>${escape(config.postalAddress)}<br>Du mottar dette fordi du har bekreftet abonnementet ditt.<br><a href="{{ unsubscribe }}" style="color:#194b3d">Meld meg av nyhetsbrevet</a></p><p style="font-size:12px"><a href="https://www.brevo.com" style="color:#526559">Sent with Brevo</a></p></td></tr></table></td></tr></table></body></html>`;
}
function contactStatus(contact, listId) {
  if (!contact) return 'unsubscribed';
  return contact.emailBlacklisted || contact.listUnsubscribed?.includes(listId) ? 'unsubscribed' : 'active';
}

function createService({ store, provider, now = Date.now }) {
  const configPath = 'newsletterPrivate/config';
  const config = async () => ({ senderName: 'Raluca · Vaskmedmeg', senderEmail: '', postalAddress: '', listId: 0, templateId: 0, ...await store.get(configPath) });
  const configured = (c) => c.senderEmail && c.postalAddress && c.listId > 0 && c.templateId > 0;
  async function ready() {
    const c = await config();
    if (!configured(c) || !await provider.available()) fail('brevo_not_configured', 409);
    const senders = await provider.call('/senders');
    if (!senders.senders?.some((s) => s.email.toLowerCase() === c.senderEmail && s.active)) fail('sender_not_verified', 409);
    await provider.call(`/contacts/lists/${c.listId}`);
    const template = await provider.call(`/smtp/templates/${c.templateId}`);
    if (!template.isActive) fail('confirmation_template_inactive', 409);
    return c;
  }
  async function requestConfirmation(sub, c) {
    let claimed = false;
    await store.tx(`newsletterSubscribers/${sub.id}`, (old) => {
      claimed = false;
      if (old?.status !== 'pending' || old.confirmationRequestedAt || old.confirmationLeaseAt > now() - 300000) return null;
      claimed = true;
      return { confirmationLeaseAt: now() };
    });
    if (!claimed) return false;
    // An old list membership must not count as a new confirmation after resubscription.
    let existing;
    try { existing = await provider.call(`/contacts/${encodeURIComponent(sub.email)}`); }
    catch (e) { if (e.providerStatus !== 404) throw e; }
    if (existing?.listIds?.includes(c.listId)) await provider.call(`/contacts/lists/${c.listId}/contacts/remove`, 'POST', { emails: [sub.email] });
    await provider.call('/contacts/doubleOptinConfirmation', 'POST', {
      email: sub.email, includeListIds: [c.listId], templateId: c.templateId,
      redirectionUrl: 'https://ralunorvegia.web.app/?newsletter=confirmed#newsletter',
      contactPixelTrackingConsent: false,
    });
    await store.tx(`newsletterSubscribers/${sub.id}`, (old) => old?.status === 'pending' ? { confirmationRequestedAt: now(), confirmationError: '' } : null);
    return true;
  }
  async function subscribe(input, ip) {
    if (input.website) return { saved: true, confirmationAvailable: false };
    if (input.consent !== true) fail('consent_required');
    const address = email(input.email), id = hash(address), time = now();
    await store.tx(`newsletterLimits/${hash(ip || 'unknown')}`, (old) => {
      const current = old?.window > time - 3600000 ? old : { count: 0, window: time };
      if (current.count >= 20) fail('rate_limited', 429);
      return { ...current, count: current.count + 1, expiresAt: new Date(time + 86400000) };
    });
    const c = await config();
    let send = false;
    await store.tx(`newsletterSubscribers/${id}`, (old) => {
      send = false;
      if (old?.status === 'active' || old?.lastRequestedAt > time - 1800000) return null;
      send = true;
      return { email: address, status: 'pending', source: 'website', consentVersion: 'newsletter-v1',
        consentAt: time, createdAt: old?.createdAt || time, lastRequestedAt: time,
        confirmationRequestedAt: 0, confirmationError: '', updatedAt: time };
    });
    let available = false;
    try { available = !!configured(c) && await provider.available(); } catch { /* Save the signup even during a provider outage. */ }
    if (send && available) {
      try { await requestConfirmation({ id, email: address }, c); }
      catch { await store.set(`newsletterSubscribers/${id}`, { confirmationError: 'confirmation_failed' }); }
    }
    // Same response for new, duplicate and already confirmed addresses.
    return { saved: true, confirmationAvailable: available };
  }
  async function saveConfig(input) {
    const c = {
      senderName: text(input.senderName, 100), senderEmail: input.senderEmail ? email(input.senderEmail) : '',
      postalAddress: text(input.postalAddress, 300), listId: Number(input.listId) || 0, templateId: Number(input.templateId) || 0,
    };
    if (![c.listId, c.templateId].every((v) => Number.isSafeInteger(v) && v >= 0)) fail('invalid_config');
    const old = await config();
    if (old.listId && c.listId !== old.listId && await store.count('newsletterSubscribers') > 0) fail('list_locked', 409);
    await store.set(configPath, c);
    return c;
  }
  async function sync() {
    const c = await ready(), contacts = new Map();
    for (let offset = 0; ; offset += 500) {
      if (offset >= 10000) fail('audience_limit', 409);
      const page = await provider.call(`/contacts/lists/${c.listId}/contacts?limit=500&offset=${offset}`);
      for (const contact of page.contacts || []) if (contact.email) contacts.set(contact.email.toLowerCase(), contact);
      if ((page.contacts || []).length < 500) break;
    }
    const subscribers = await store.all('newsletterSubscribers');
    for (const sub of subscribers) {
      if (!sub.confirmationRequestedAt || sub.status === 'unsubscribed') continue;
      const contact = contacts.get(sub.email);
      if (sub.status === 'pending' && !contact) continue;
      const status = contactStatus(contact, c.listId);
      if (sub.status !== status) await store.tx(`newsletterSubscribers/${sub.id}`, (current) => {
        if (current?.status === 'unsubscribed' || !current?.confirmationRequestedAt) return null;
        return { status, updatedAt: now(), ...(status === 'active' ? { confirmedAt: now() } : { unsubscribedAt: now() }) };
      });
    }
    return subscribers.length;
  }
  async function dashboard(cursor = '') {
    const c = await config();
    const [active, pending, unsubscribed, subscribers, campaigns, keyAvailable] = await Promise.all([
      store.count('newsletterSubscribers', ['status', 'active']), store.count('newsletterSubscribers', ['status', 'pending']),
      store.count('newsletterSubscribers', ['status', 'unsubscribed']), store.page('newsletterSubscribers', cursor),
      store.recent('newsletterCampaigns', 40), provider.available(),
    ]);
    let verified = false, connectionError = '';
    if (keyAvailable && configured(c)) {
      try { await ready(); verified = true; } catch (e) { connectionError = e.code || 'provider_unavailable'; }
    }
    return { config: c, connection: { keyAvailable, configured: !!configured(c), ready: verified, error: connectionError },
      counts: { active, pending, unsubscribed }, ...subscribers, campaigns };
  }
  async function saveCampaign(input, uid) {
    const value = campaignInput(input), id = input.id || store.id();
    if (!/^[\w-]{1,100}$/.test(id)) fail('invalid_campaign');
    await store.tx(`newsletterCampaigns/${id}`, (old) => {
      if (old && old.status !== 'draft') fail('campaign_locked', 409);
      if (old && old.version !== input.version) fail('draft_changed', 409);
      return { ...value, version: (old?.version || 0) + 1, testedVersion: 0, status: 'draft', updatedAt: now(),
        createdAt: old?.createdAt || now(), updatedBy: uid, providerId: old?.providerId || 0 };
    });
    return { id, ...await store.get(`newsletterCampaigns/${id}`) };
  }
  async function lockedCampaign(id, version, action) {
    let value;
    await store.tx(`newsletterCampaigns/${id}`, (old) => {
      if (!old || old.status !== 'draft') fail('campaign_locked', 409);
      if (old.version !== version) fail('draft_changed', 409);
      if (action === 'send' && old.testedVersion !== old.version) fail('test_required', 409);
      value = old;
      return { status: 'preparing', updatedAt: now() };
    });
    return value;
  }
  async function dispatch(id, input, adminEmail, action) {
    const c = await ready();
    const path = `newsletterCampaigns/${id}`;
    const draft = await lockedCampaign(id, input.version, action);
    let dispatchStarted = false;
    try {
      let audience = [];
      if (action === 'send') {
        await sync();
        audience = (await store.all('newsletterSubscribers')).filter((s) => s.status === 'active');
        if (!audience.length) fail('empty_audience', 409);
        if (input.recipientCount !== audience.length) fail('audience_changed', 409);
      }
      const data = { name: `Vaskmedmeg ${id}`, subject: draft.subject, previewText: draft.preheader,
        sender: { email: c.senderEmail, name: c.senderName }, replyTo: c.senderEmail, type: 'classic',
        htmlContent: renderEmail(draft, c), mirrorActive: false };
      if (action === 'send') {
        let folderId = c.campaignFolderId;
        if (!folderId) {
          const folder = await provider.call('/contacts/folders', 'POST', { name: 'Vaskmedmeg campaigns' });
          folderId = folder.id;
          await store.set(configPath, { campaignFolderId: folderId });
        }
        const list = await provider.call('/contacts/lists', 'POST', { name: `Audience ${id}`, folderId });
        await store.set(path, { audienceListId: list.id, recipientCount: audience.length });
        for (let i = 0; i < audience.length; i += 150) await provider.call(`/contacts/lists/${list.id}/contacts/add`, 'POST', { emails: audience.slice(i, i + 150).map((s) => s.email) });
        data.recipients = { listIds: [list.id] };
      }
      let providerId = draft.providerId;
      if (providerId) await provider.call(`/emailCampaigns/${providerId}`, 'PUT', data);
      else {
        const created = await provider.call('/emailCampaigns', 'POST', data);
        providerId = created.id;
        await store.set(path, { providerId });
      }
      if (action === 'test') {
        await provider.call(`/emailCampaigns/${providerId}/sendTest`, 'POST', { emailTo: [email(adminEmail)] });
        await store.set(path, { status: 'draft', testedVersion: draft.version, testedAt: now() });
      } else {
        // Persist before the external side effect. Ambiguous failures must not auto-retry.
        await store.set(path, { status: 'dispatching', dispatchStartedAt: now() });
        dispatchStarted = true;
        await provider.call(`/emailCampaigns/${providerId}/sendNow`, 'POST', {});
        await store.set(path, { status: 'queued', queuedAt: now(), updatedAt: now() });
      }
      return { accepted: true };
    } catch (error) {
      await store.set(path, { status: dispatchStarted ? 'needs_review' : 'draft', lastError: error.code || 'provider_error', updatedAt: now() });
      throw error;
    }
  }
  async function report(id) {
    const draft = await store.get(`newsletterCampaigns/${id}`);
    if (!draft?.providerId) fail('campaign_not_found', 404);
    const data = await provider.call(`/emailCampaigns/${draft.providerId}?statistics=globalStats&excludeHtmlContent=true`);
    const stats = data.statistics?.globalStats || {};
    const safeStats = Object.fromEntries(['sent', 'delivered', 'uniqueViews', 'uniqueClicks', 'unsubscriptions', 'hardBounces', 'softBounces'].map((key) => [key, Number(stats[key]) || 0]));
    const status = ['draft', 'preparing'].includes(draft.status) ? draft.status : data.status === 'draft' ? 'needs_review' : data.status;
    await store.set(`newsletterCampaigns/${id}`, { providerStatus: data.status, status, stats: safeStats, reportAt: now() });
    return { status, stats: safeStats };
  }
  async function unsubscribe(id) {
    const sub = await store.get(`newsletterSubscribers/${id}`);
    if (!sub) fail('subscriber_not_found', 404);
    // Local suppression happens first even if the provider is temporarily unavailable.
    await store.set(`newsletterSubscribers/${id}`, { status: 'unsubscribed', unsubscribedAt: now(), confirmationRequestedAt: 0 });
    if (await provider.available()) {
      try { await provider.call(`/contacts/${encodeURIComponent(sub.email)}`, 'PUT', { emailBlacklisted: true }); }
      catch (e) { if (e.providerStatus !== 404) throw e; }
    }
    return { ok: true };
  }
  async function confirmations() {
    const c = await ready();
    let requested = 0;
    const pending = (await store.all('newsletterSubscribers')).filter((s) => s.status === 'pending' && !s.confirmationRequestedAt).slice(0, 20);
    for (const sub of pending) {
      if (await requestConfirmation(sub, c)) requested++;
    }
    return { requested };
  }
  return { subscribe, saveConfig, dashboard, sync, saveCampaign, dispatch, report, unsubscribe, confirmations, ready };
}

module.exports = { createService, NewsletterError, assertAdmin, email, hash, campaignInput, renderEmail, contactStatus };
