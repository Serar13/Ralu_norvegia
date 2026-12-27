import { auth } from '../firebase.js';

const endpoint = import.meta.env.VITE_NEWSLETTER_API_URL || 'https://europe-west1-ralunorvegia.cloudfunctions.net/newsletterApi';
export async function newsletterApi(path, body) {
  if (!auth.currentUser) throw Object.assign(new Error('authentication_required'), { code: 'authentication_required' });
  const token = await auth.currentUser.getIdToken(true);
  const response = await fetch(`${endpoint}/admin${path}`, {
    method: body === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(290000),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { code: result.error });
  return result;
}
