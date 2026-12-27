const functions = require('firebase-functions/v1');
const admin = require('firebase-admin');
const { randomUUID } = require('node:crypto');
const { createService, NewsletterError, assertAdmin } = require('./core');
admin.initializeApp();

const PROJECT = process.env.GCLOUD_PROJECT || 'ralunorvegia';
let cachedSecret;
async function brevoKey() {
  if (cachedSecret?.expires > Date.now()) return cachedSecret.value;
  const credential = admin.app().options.credential || admin.credential.applicationDefault();
  const token = await credential.getAccessToken();
  const response = await fetch(`https://secretmanager.googleapis.com/v1/projects/${PROJECT}/secrets/BREVO_API_KEY/versions/latest:access`, {
    headers: { Authorization: `Bearer ${token.access_token}` }, signal: AbortSignal.timeout(10000),
  });
  if ([403, 404].includes(response.status)) return '';
  if (!response.ok) throw new NewsletterError('secret_unavailable', 503);
  const result = await response.json();
  const value = Buffer.from(result.payload.data, 'base64').toString('utf8').trim();
  cachedSecret = { value, expires: Date.now() + 60000 };
  return value;
}
const provider = {
  available: async () => !!await brevoKey(),
  async call(path, method = 'GET', body) {
    const key = await brevoKey();
    if (!key) throw new NewsletterError('brevo_not_configured', 409);
    let response;
    try {
      response = await fetch(`https://api.brevo.com/v3${path}`, {
        method, headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000),
      });
    } catch { throw new NewsletterError('provider_unavailable', 503); }
    if (!response.ok) {
      const error = new NewsletterError(response.status === 429 ? 'provider_limit' : response.status === 401 ? 'provider_auth' : 'provider_rejected', 502);
      error.providerStatus = response.status;
      throw error;
    }
    return response.status === 204 ? {} : response.json();
  },
};
const db = () => admin.firestore();
const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const store = {
  id: randomUUID,
  async get(path) { return (await db().doc(path).get()).data(); },
  async set(path, data) { await db().doc(path).set(data, { merge: true }); },
  async tx(path, update) {
    return db().runTransaction(async (tx) => {
      const ref = db().doc(path), old = await tx.get(ref);
      const data = update(old.data());
      if (data) tx.set(ref, data, { merge: true });
    });
  },
  async count(name, filter) {
    let query = db().collection(name);
    if (filter) query = query.where(filter[0], '==', filter[1]);
    return (await query.count().get()).data().count;
  },
  async all(name) {
    const result = await db().collection(name).limit(10001).get();
    if (result.size > 10000) throw new NewsletterError('audience_limit', 409);
    return rows(result);
  },
  async recent(name, limit) { return rows(await db().collection(name).orderBy('updatedAt', 'desc').limit(limit).get()); },
  async page(name, cursor) {
    let query = db().collection(name).orderBy(admin.firestore.FieldPath.documentId()).limit(51);
    if (cursor && /^[a-f0-9]{64}$/.test(cursor)) query = query.startAfter(cursor);
    const result = rows(await query.get());
    return { subscribers: result.slice(0, 50), nextCursor: result.length > 50 ? result[49].id : '' };
  },
};
const service = createService({ store, provider });
const origins = new Set(['https://ralunorvegia.web.app', 'https://ralunorvegia.firebaseapp.com', 'https://ralunorvegia-admin.web.app', 'https://ralunorvegia-admin.firebaseapp.com', 'https://vaskmedmeg.no', 'https://www.vaskmedmeg.no']);
const originAllowed = (origin) => origins.has(origin) || /^http:\/\/(localhost|127\.0\.0\.1):51[7-8][0-9]$/.test(origin || '');

async function handler(req, res) {
  res.set('Cache-Control', 'no-store').set('X-Content-Type-Options', 'nosniff');
  const origin = req.get('origin');
  if (origin && !originAllowed(origin)) return res.status(403).json({ error: 'origin_denied' });
  if (origin) res.set('Access-Control-Allow-Origin', origin).set('Vary', 'Origin');
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS').set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  const path = req.path.replace(/\/$/, '');
  try {
    if (req.method === 'POST' && !req.is('application/json')) throw new NewsletterError('json_required', 415);
    if (Number(req.get('content-length')) > 40000) throw new NewsletterError('request_too_large', 413);
    if (req.method === 'POST' && path === '/subscribe') return res.json(await service.subscribe(req.body || {}, req.ip));
    if (!path.startsWith('/admin/')) throw new NewsletterError('not_found', 404);
    const bearer = req.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
    if (!bearer) throw new NewsletterError('authentication_required', 401);
    let token;
    try { token = await admin.auth().verifyIdToken(bearer, true); }
    catch { throw new NewsletterError('authentication_required', 401); }
    const profile = await store.get(`users/${token.uid}`);
    assertAdmin(token, profile);
    const body = req.body || {};
    if (req.method === 'GET' && path === '/admin/dashboard') return res.json(await service.dashboard(req.query.cursor));
    if (req.method === 'POST' && path === '/admin/config') return res.json(await service.saveConfig(body));
    if (req.method === 'POST' && path === '/admin/check') { await service.ready(); return res.json({ verified: true }); }
    if (req.method === 'POST' && path === '/admin/sync') { await service.sync(); return res.json(await service.dashboard()); }
    if (req.method === 'POST' && path === '/admin/confirmations') return res.json(await service.confirmations());
    if (req.method === 'POST' && path === '/admin/campaigns') return res.json(await service.saveCampaign(body, token.uid));
    const campaign = path.match(/^\/admin\/campaigns\/([\w-]{1,100})\/(test|send|report)$/);
    if (req.method === 'POST' && campaign) {
      const [, id, action] = campaign;
      return res.json(action === 'report' ? await service.report(id) : await service.dispatch(id, body, token.email, action));
    }
    const subscriber = path.match(/^\/admin\/subscribers\/([a-f0-9]{64})\/unsubscribe$/);
    if (req.method === 'POST' && subscriber) return res.json(await service.unsubscribe(subscriber[1]));
    throw new NewsletterError('not_found', 404);
  } catch (error) {
    if (!(error instanceof NewsletterError)) functions.logger.error('Newsletter operation failed', { code: error.code || 'internal' });
    return res.status(error.status || 500).json({ error: error instanceof NewsletterError ? error.code : 'internal_error' });
  }
}
exports.newsletterApi = functions.region('europe-west1').runWith({ timeoutSeconds: 300, memory: '256MB', maxInstances: 3 }).https.onRequest(handler);
