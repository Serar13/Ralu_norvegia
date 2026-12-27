const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { hash } = require('../core');

const base = 'https://europe-west1-ralunorvegia.cloudfunctions.net/newsletterApi';
const project = 'ralunorvegia';
const address = process.argv[2] || `newsletter-qa-${Date.now()}@example.invalid`;
if (!/^newsletter-qa-[a-z0-9-]+@example\.invalid$/.test(address)) throw new Error('Only isolated newsletter QA addresses are allowed.');
const docUrl = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/newsletterSubscribers/${hash(address)}`;

async function main() {
  const token = execFileSync('gcloud', ['auth', 'print-access-token'], { encoding: 'utf8' }).trim();
  const headers = { Authorization: `Bearer ${token}`, 'X-Goog-User-Project': project };
  const post = (body) => fetch(`${base}/subscribe`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    let response = await post({ email: address, consent: true });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).saved, true);
    const stored = await fetch(docUrl, { headers });
    assert.equal(stored.status, 200);
    const record = (await stored.json()).fields;
    assert.equal(record.email.stringValue, address);
    assert.equal(record.status.stringValue, 'pending');
    assert.equal(record.source.stringValue, 'website');
    assert.equal(record.consentVersion.stringValue, 'newsletter-v1');
    response = await post({ email: address.toUpperCase(), consent: true });
    assert.equal(response.status, 200);
    const duplicate = (await (await fetch(docUrl, { headers })).json()).fields;
    assert.deepEqual(duplicate.createdAt, record.createdAt);
    assert.equal((await post({ email: address })).status, 400);
    assert.equal((await fetch(`${base}/admin/dashboard`)).status, 401);
    console.log('PASS: live persistence, normalization, deduplication, consent validation and unauthenticated admin denial.');
  } finally {
    const result = await fetch(docUrl, { method: 'DELETE', headers });
    if (!result.ok && result.status !== 404) throw new Error('QA cleanup failed.');
    console.log('QA subscriber removed; no newsletter was sent.');
  }
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; });
