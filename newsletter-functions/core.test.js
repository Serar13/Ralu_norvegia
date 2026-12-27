const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createService, assertAdmin, email, hash, campaignInput, renderEmail, NewsletterError } = require('./core');

const configuration = { senderEmail: 'ralu@example.no', senderName: 'Raluca', postalAddress: 'Test address, Norway', listId: 5, templateId: 6 };
const message = { subject: 'Vasketips', preheader: 'A little inspiration', body: 'Hello!\nA clean home.', ctaLabel: 'Read', ctaUrl: 'https://example.no' };
function fixture({ connected = true, failSend = false } = {}) {
  const docs = new Map(), calls = [], remote = [];
  let time = 1800000000000, sequence = 10;
  const store = {
    id: () => `campaign-${sequence++}`,
    get: async (path) => structuredClone(docs.get(path)),
    set: async (path, data) => docs.set(path, { ...docs.get(path), ...structuredClone(data) }),
    async tx(path, update) { const result = update(structuredClone(docs.get(path))); if (result) docs.set(path, { ...docs.get(path), ...structuredClone(result) }); },
    async all(name) { return [...docs].filter(([key]) => key.startsWith(`${name}/`)).map(([key, value]) => ({ id: key.split('/')[1], ...structuredClone(value) })); },
    async count(name, filter) { return (await this.all(name)).filter((v) => !filter || v[filter[0]] === filter[1]).length; },
    async recent(name) { return this.all(name); },
    async page(name) { return { subscribers: await this.all(name), nextCursor: '' }; },
  };
  const provider = {
    available: async () => connected,
    async call(path, method = 'GET', body) {
      calls.push({ path, method, body });
      if (path === '/senders') return { senders: [{ email: configuration.senderEmail, active: true }] };
      if (path === '/smtp/templates/6') return { isActive: true };
      if (path.startsWith('/contacts/lists/5/contacts?')) return { contacts: remote };
      if (path.endsWith('/sendNow') && failSend) throw new NewsletterError('provider_unavailable', 503);
      if (path === '/emailCampaigns' || path === '/contacts/lists' || path === '/contacts/folders') return { id: sequence++ };
      if (path.startsWith('/emailCampaigns/') && method === 'GET') return { status: failSend ? 'queued' : 'sent', statistics: { globalStats: { sent: 1, delivered: 1, uniqueViews: 0 } } };
      return {};
    },
  };
  docs.set('newsletterPrivate/config', configuration);
  const service = createService({ store, provider, now: () => time });
  function subscriber(address, status = 'active') {
    const id = hash(address);
    docs.set(`newsletterSubscribers/${id}`, { email: address, status, confirmationRequestedAt: time - 1000, createdAt: time - 1000 });
    remote.push({ email: address, emailBlacklisted: status === 'unsubscribed' });
    return id;
  }
  return { service, docs, calls, remote, store, provider, subscriber, advance: (ms) => { time += ms; } };
}

test('normalizes email without truncating overlong addresses', () => {
  assert.equal(email(' Ralu@Example.NO '), 'ralu@example.no');
  for (const invalid of ['a\nb@example.no', 'not-an-email', `${'a'.repeat(250)}@example.no`, null]) assert.throws(() => email(invalid));
});
test('newsletter access requires both trusted claim and admin profile', () => {
  assert.throws(() => assertAdmin({ uid: 'u' }, { role: 'admin' }), /newsletter_access_denied/);
  assert.throws(() => assertAdmin({ uid: 'u', newsletterAdmin: true }, { role: 'customer' }), /newsletter_access_denied/);
  assert.doesNotThrow(() => assertAdmin({ uid: 'u', newsletterAdmin: true }, { role: 'admin' }));
});
test('signups are persisted pending without Brevo and duplicates are idempotent', async () => {
  const f = fixture({ connected: false });
  const first = await f.service.subscribe({ email: ' New@Example.NO ', consent: true }, 'ip');
  const duplicate = await f.service.subscribe({ email: 'new@example.no', consent: true }, 'ip');
  assert.deepEqual(first, { saved: true, confirmationAvailable: false });
  assert.deepEqual(duplicate, first);
  assert.equal(await f.store.count('newsletterSubscribers'), 1);
  assert.equal((await f.store.get(`newsletterSubscribers/${hash('new@example.no')}`)).status, 'pending');
  assert.equal(f.calls.length, 0);
});
test('consent is mandatory and honeypots create no subscriber', async () => {
  const f = fixture();
  await assert.rejects(() => f.service.subscribe({ email: 'new@example.no' }, 'ip'), /consent_required/);
  await f.service.subscribe({ email: 'new@example.no', consent: true, website: 'bot' }, 'ip');
  assert.equal(await f.store.count('newsletterSubscribers'), 0);
});
test('rate limiting does not store raw IP addresses', async () => {
  const f = fixture({ connected: false });
  for (let i = 0; i < 20; i++) await f.service.subscribe({ email: `test${i}@example.no`, consent: true }, '192.0.2.1');
  await assert.rejects(() => f.service.subscribe({ email: 'test21@example.no', consent: true }, '192.0.2.1'), /rate_limited/);
  assert.ok([...f.docs.keys()].every((key) => !key.includes('192.0.2.1')));
});
test('provider outage does not lose signup or claim confirmation was sent', async () => {
  const f = fixture();
  f.provider.available = async () => { throw new Error('offline'); };
  const result = await f.service.subscribe({ email: 'new@example.no', consent: true }, 'ip');
  assert.equal(result.confirmationAvailable, false);
  assert.equal(await f.store.count('newsletterSubscribers'), 1);
});
test('double opt-in is requested once and does not activate the subscriber', async () => {
  const f = fixture();
  await f.service.subscribe({ email: 'new@example.no', consent: true }, 'ip');
  await f.service.subscribe({ email: 'new@example.no', consent: true }, 'ip');
  assert.equal(f.calls.filter((c) => c.path === '/contacts/doubleOptinConfirmation').length, 1);
  assert.equal((await f.store.get(`newsletterSubscribers/${hash('new@example.no')}`)).status, 'pending');
});
test('sync confirms only known signups; blacklists and local suppression are honored', async () => {
  const f = fixture();
  const a = f.subscriber('confirmed@example.no', 'pending');
  const b = f.subscriber('blocked@example.no');
  f.remote.find((c) => c.email === 'blocked@example.no').emailBlacklisted = true;
  f.remote.push({ email: 'unknown@example.no', emailBlacklisted: false });
  await f.service.sync();
  assert.equal((await f.store.get(`newsletterSubscribers/${a}`)).status, 'active');
  assert.equal((await f.store.get(`newsletterSubscribers/${b}`)).status, 'unsubscribed');
  assert.equal(await f.store.count('newsletterSubscribers'), 2);
  await f.service.unsubscribe(a);
  await f.service.sync();
  assert.equal((await f.store.get(`newsletterSubscribers/${a}`)).status, 'unsubscribed');
});
test('unsubscribed people require a new signup instead of silent reactivation', async () => {
  const f = fixture();
  const id = f.subscriber('old@example.no', 'unsubscribed');
  f.remote[0].emailBlacklisted = false;
  await f.service.sync();
  assert.equal((await f.store.get(`newsletterSubscribers/${id}`)).status, 'unsubscribed');
});
test('safe HTML escapes content and includes unsubscribe and provider branding', () => {
  const html = renderEmail({ ...message, body: '<script>"bad"</script>' }, configuration);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('{{ unsubscribe }}'));
  assert.ok(html.includes('Sent with Brevo'));
  for (const url of ['javascript:alert(1)', 'http://example.no', 'https://u:pass@example.no']) assert.throws(() => campaignInput({ ...message, ctaUrl: url }), /invalid_url/);
});
test('missing configuration cannot send but drafts can be saved', async () => {
  const f = fixture({ connected: false });
  const draft = await f.service.saveCampaign(message, 'u');
  await assert.rejects(() => f.service.dispatch(draft.id, { version: draft.version }, 'admin@example.no', 'test'), /brevo_not_configured/);
  assert.equal(f.calls.length, 0);
});
test('tests go only to admin and changing a draft invalidates its test', async () => {
  const f = fixture();
  const draft = await f.service.saveCampaign(message, 'u');
  await f.service.dispatch(draft.id, { version: draft.version }, 'admin@example.no', 'test');
  assert.deepEqual(f.calls.find((c) => c.path.endsWith('/sendTest')).body.emailTo, ['admin@example.no']);
  assert.equal((await f.store.get(`newsletterCampaigns/${draft.id}`)).testedVersion, 1);
  const updated = await f.service.saveCampaign({ ...draft, body: 'Changed' }, 'u');
  assert.equal(updated.testedVersion, 0);
  await assert.rejects(() => f.service.dispatch(draft.id, { version: updated.version }, 'admin@example.no', 'send'), /test_required/);
});
test('sending uses a dedicated audience with only confirmed local subscribers', async () => {
  const f = fixture();
  f.subscriber('active@example.no');
  f.subscriber('pending@example.no', 'pending'); f.remote.pop();
  f.subscriber('blocked@example.no', 'unsubscribed');
  f.remote.push({ email: 'foreign@example.no', emailBlacklisted: false });
  const draft = await f.service.saveCampaign(message, 'u');
  await f.service.dispatch(draft.id, { version: draft.version }, 'admin@example.no', 'test');
  await f.service.dispatch(draft.id, { version: draft.version, recipientCount: 1 }, 'admin@example.no', 'send');
  assert.deepEqual(f.calls.find((c) => c.path.endsWith('/contacts/add')).body.emails, ['active@example.no']);
  assert.equal((await f.store.get(`newsletterCampaigns/${draft.id}`)).status, 'queued');
});
test('concurrent sends dispatch once, and accepted campaigns cannot be resent', async () => {
  const f = fixture(); f.subscriber('active@example.no');
  const draft = await f.service.saveCampaign(message, 'u');
  await f.service.dispatch(draft.id, { version: draft.version }, 'admin@example.no', 'test');
  const results = await Promise.allSettled([1, 2].map(() => f.service.dispatch(draft.id, { version: draft.version, recipientCount: 1 }, 'admin@example.no', 'send')));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(f.calls.filter((c) => c.path.endsWith('/sendNow')).length, 1);
});
test('ambiguous provider failure is locked for review and report reconciles actual status', async () => {
  const f = fixture({ failSend: true }); f.subscriber('active@example.no');
  const draft = await f.service.saveCampaign(message, 'u');
  await f.service.dispatch(draft.id, { version: draft.version }, 'admin@example.no', 'test');
  await assert.rejects(() => f.service.dispatch(draft.id, { version: draft.version, recipientCount: 1 }, 'admin@example.no', 'send'), /provider_unavailable/);
  assert.equal((await f.store.get(`newsletterCampaigns/${draft.id}`)).status, 'needs_review');
  await assert.rejects(() => f.service.dispatch(draft.id, { version: draft.version, recipientCount: 1 }, 'admin@example.no', 'send'), /campaign_locked/);
  assert.equal((await f.service.report(draft.id)).status, 'queued');
});
test('audience changes fail closed before dispatch', async () => {
  const f = fixture(); f.subscriber('active@example.no');
  const draft = await f.service.saveCampaign(message, 'u');
  await f.service.dispatch(draft.id, { version: draft.version }, 'admin@example.no', 'test');
  await assert.rejects(() => f.service.dispatch(draft.id, { version: draft.version, recipientCount: 2 }, 'admin@example.no', 'send'), /audience_changed/);
  assert.equal(f.calls.filter((c) => c.path.endsWith('/sendNow')).length, 0);
  assert.equal((await f.store.get(`newsletterCampaigns/${draft.id}`)).status, 'draft');
});
test('pending confirmations can be resumed once setup is complete', async () => {
  const f = fixture();
  await f.store.set(`newsletterSubscribers/${hash('waiting@example.no')}`, { email: 'waiting@example.no', status: 'pending', confirmationRequestedAt: 0 });
  assert.equal((await f.service.confirmations()).requested, 1);
  assert.equal((await f.service.confirmations()).requested, 0);
});

test('old Brevo list membership is removed before requesting fresh consent', async () => {
  const f = fixture();
  const call = f.provider.call;
  f.provider.call = async (path, method, body) => {
    if (path === '/contacts/old%40example.no') return { listIds: [5] };
    return call(path, method, body);
  };
  await f.service.subscribe({ email: 'old@example.no', consent: true }, 'ip');
  const remove = f.calls.findIndex((c) => c.path.endsWith('/contacts/remove'));
  const confirm = f.calls.findIndex((c) => c.path.endsWith('/doubleOptinConfirmation'));
  assert.ok(remove >= 0 && confirm > remove);
});

test('simultaneous pending-confirmation actions do not request duplicate emails', async () => {
  const f = fixture();
  await f.store.set(`newsletterSubscribers/${hash('waiting@example.no')}`, { email: 'waiting@example.no', status: 'pending', confirmationRequestedAt: 0 });
  const results = await Promise.all([f.service.confirmations(), f.service.confirmations()]);
  assert.equal(results.reduce((sum, r) => sum + r.requested, 0), 1);
  assert.equal(f.calls.filter((c) => c.path.endsWith('/doubleOptinConfirmation')).length, 1);
});
