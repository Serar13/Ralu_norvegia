const endpoint = import.meta.env.VITE_NEWSLETTER_API_URL || 'https://europe-west1-ralunorvegia.cloudfunctions.net/newsletterApi';

export async function subscribeNewsletter(data) {
  const response = await fetch(`${endpoint}/subscribe`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    signal: AbortSignal.timeout(30000),
  });
  const result = await response.json();
  if (!response.ok) {
    const messages = {
      invalid_email: 'Skriv inn en gyldig e-postadresse.', consent_required: 'Du må samtykke til nyhetsbrevet.',
      rate_limited: 'For mange forsøk. Prøv igjen om en stund.',
    };
    throw new Error(messages[result.error] || 'Kunne ikke lagre påmeldingen. Prøv igjen senere.');
  }
  return result;
}
