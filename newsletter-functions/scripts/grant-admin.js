const { execFileSync } = require('node:child_process');
const { assertAdmin } = require('../core');

async function main() {
  const email = process.argv[2];
  if (!email || !email.includes('@')) throw new Error('Usage: node scripts/grant-admin.js <admin-email>');
  const projectId = process.env.GCLOUD_PROJECT || 'ralunorvegia';
  const token = execFileSync('gcloud', ['auth', 'print-access-token'], { encoding: 'utf8' }).trim();
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Goog-User-Project': projectId };
  const lookup = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:lookup`, { method: 'POST', headers, body: JSON.stringify({ email: [email] }) });
  if (!lookup.ok) throw new Error(`Could not look up the administrator account (${lookup.status}).`);
  const user = (await lookup.json()).users?.[0];
  if (!user || user.disabled) throw new Error('Active administrator account not found.');
  const response = await fetch(`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/users/${user.localId}`, { headers });
  if (!response.ok) throw new Error('Could not verify the administrator profile.');
  const { fields } = await response.json();
  const profile = { role: fields?.role?.stringValue, isAdmin: fields?.isAdmin?.booleanValue, admin: fields?.admin?.booleanValue };
  assertAdmin({ uid: user.localId, newsletterAdmin: true }, profile);
  const claims = JSON.parse(user.customAttributes || '{}');
  const update = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:update`, { method: 'POST', headers, body: JSON.stringify({ localId: user.localId, customAttributes: JSON.stringify({ ...claims, newsletterAdmin: true }) }) });
  if (!update.ok) throw new Error(`Could not grant newsletter access (${update.status}).`);
  console.log('Newsletter access granted. Refresh the webadmin session.');
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; });
