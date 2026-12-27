export const newsletterMessages = {
  ro: {
    saveConfig: 'Salveaza configurarea',
    campaigns: 'Campanii', subscribers: 'Abonati', settings: 'Conexiune Brevo', active: 'Confirmati', pending: 'In asteptare', unsubscribed: 'Dezabonati',
    connected: 'Brevo conectat', notReady: 'Configurare Brevo incompleta. Abonarile se salveaza; trimiterea nu este activata.',
    quota: 'Brevo Free: 300 e-mailuri/zi. Confirmarile si testele consuma din limita contului. Campaniile pot fi suspendate la epuizarea creditelor.',
    newCampaign: 'Campanie noua', subject: 'Subiect', preheader: 'Text de previzualizare', body: 'Mesaj', ctaLabel: 'Text buton (optional)', ctaUrl: 'Link HTTPS',
    save: 'Salveaza ciorna', test: 'Trimite test catre mine', send: 'Trimite campania', preview: 'Previzualizare', close: 'Inchide', cancel: 'Anuleaza',
    refresh: 'Actualizeaza', sync: 'Sincronizeaza Brevo', confirmations: 'Trimite confirmarile restante (max. 20)', empty: 'Nicio campanie inca.', noSubscribers: 'Niciun abonat pe aceasta pagina.',
    email: 'E-mail', status: 'Status', date: 'Inscriere', source: 'Sursa', unsubscribe: 'Dezaboneaza', next: 'Pagina urmatoare', first: 'Prima pagina',
    senderName: 'Nume expeditor', senderEmail: 'E-mail expeditor verificat', address: 'Adresa postala a firmei', listId: 'ID lista dedicata newsletterului', templateId: 'ID sablon de confirmare (double opt-in)',
    apiKey: 'Cheie API in Secret Manager', present: 'Configurata', missing: 'Lipseste', check: 'Verifica expeditorul', brevoAccount: 'Deschide Brevo',
    saved: 'Ciorna salvata.', configSaved: 'Configurare salvata.', tested: 'Brevo a acceptat testul pentru adresa ta.', accepted: 'Brevo a acceptat campania. Statusul livrarii apare in raport.',
    synced: 'Abonatii au fost sincronizati.', confirmationSent: 'Cereri de confirmare acceptate:', removed: 'Adresa a fost dezabonata.', verified: 'Expeditor verificat in Brevo.',
    sendTitle: 'Confirmi trimiterea?', sendBody: 'Destinatari confirmati:', sendNote: 'Doar adresele inscrise si confirmate la newsletter. Fara filtrare dupa abonamentul din aplicatie.',
    unsubscribeTitle: 'Dezabonezi aceasta adresa?', unsaved: 'Exista modificari nesalvate. Continui fara sa le salvezi?',
    draft: 'Ciorna', preparing: 'Se pregateste', dispatching: 'Se transmite', queued: 'In coada Brevo', sent: 'Trimisa', suspended: 'Suspendata in Brevo',
    needs_review: 'Necesita verificare in Brevo', in_process: 'In curs', in_review: 'In verificare', archive: 'Arhivata', cancelled: 'Anulata',
    delivered: 'Livrate', uniqueViews: 'Deschideri unice', uniqueClicks: 'Clickuri unice', unsubscriptions: 'Dezabonari', report: 'Actualizeaza raportul',
    testedVersion: 'Versiune testata', changed: 'Modificari nesalvate', readyToTest: 'Test necesar inainte de trimitere', openBrevo: 'Vezi in Brevo',
    footer: 'Dezabonare', loading: 'Se incarca...', error: 'Operatia nu a reusit. Incearca din nou.',
    accessError: 'Contul tau necesita permisiunea securizata newsletterAdmin. Accesul se acorda din backend unui administrator.',
    setupError: 'Conecteaza cheia Brevo, lista, sablonul de confirmare si expeditorul verificat.', senderError: 'Expeditorul nu este verificat/activ in Brevo.',
    providerError: 'Brevo a refuzat cererea. Verifica contul, sablonul, expeditorul si creditele in Brevo.',
    conflict: 'Datele s-au schimbat. Actualizeaza pagina si verifica noua versiune.', invalid: 'Verifica subiectul, mesajul si linkul HTTPS.',
    noAudience: 'Nu exista destinatari confirmati. Sincronizeaza abonarile cu Brevo.', reviewError: 'Campania este blocata sau deja transmisa. Verifica raportul; nu retrimitem automat.',
    secretError: 'Cheia Brevo nu poate fi citita din backend.', listLocked: 'Lista nu poate fi schimbata dupa primele inscrieri.',
  },
  en: {
    saveConfig: 'Save configuration',
    campaigns: 'Campaigns', subscribers: 'Subscribers', settings: 'Brevo connection', active: 'Confirmed', pending: 'Pending', unsubscribed: 'Unsubscribed',
    connected: 'Brevo connected', notReady: 'Brevo setup incomplete. Signups are saved; sending is not enabled.',
    quota: 'Brevo Free: 300 emails/day. Confirmations and tests use the account allowance. Campaigns may be suspended when credits run out.',
    newCampaign: 'New campaign', subject: 'Subject', preheader: 'Preview text', body: 'Message', ctaLabel: 'Button label (optional)', ctaUrl: 'HTTPS link',
    save: 'Save draft', test: 'Send test to me', send: 'Send campaign', preview: 'Preview', close: 'Close', cancel: 'Cancel',
    refresh: 'Refresh', sync: 'Sync Brevo', confirmations: 'Send pending confirmations (max. 20)', empty: 'No campaigns yet.', noSubscribers: 'No subscribers on this page.',
    email: 'Email', status: 'Status', date: 'Signed up', source: 'Source', unsubscribe: 'Unsubscribe', next: 'Next page', first: 'First page',
    senderName: 'Sender name', senderEmail: 'Verified sender email', address: 'Business postal address', listId: 'Dedicated newsletter list ID', templateId: 'Double opt-in template ID',
    apiKey: 'API key in Secret Manager', present: 'Configured', missing: 'Missing', check: 'Check sender', brevoAccount: 'Open Brevo',
    saved: 'Draft saved.', configSaved: 'Configuration saved.', tested: 'Brevo accepted the test for your email address.', accepted: 'Brevo accepted the campaign. Check its report for delivery status.',
    synced: 'Subscribers synced.', confirmationSent: 'Confirmation requests accepted:', removed: 'Address unsubscribed.', verified: 'Sender verified in Brevo.',
    sendTitle: 'Confirm sending?', sendBody: 'Confirmed recipients:', sendNote: 'Only people who signed up and confirmed the newsletter. No mobile subscription filter yet.',
    unsubscribeTitle: 'Unsubscribe this address?', unsaved: 'You have unsaved changes. Discard them?',
    draft: 'Draft', preparing: 'Preparing', dispatching: 'Dispatching', queued: 'Queued in Brevo', sent: 'Sent', suspended: 'Suspended in Brevo',
    needs_review: 'Review in Brevo required', in_process: 'Sending', in_review: 'Under review', archive: 'Archived', cancelled: 'Cancelled',
    delivered: 'Delivered', uniqueViews: 'Unique opens', uniqueClicks: 'Unique clicks', unsubscriptions: 'Unsubscribes', report: 'Refresh report',
    testedVersion: 'Tested version', changed: 'Unsaved changes', readyToTest: 'Test required before sending', openBrevo: 'View in Brevo',
    footer: 'Unsubscribe', loading: 'Loading...', error: 'The operation failed. Please try again.',
    accessError: 'Your account needs the secure newsletterAdmin permission. A backend administrator must grant it.',
    setupError: 'Connect the Brevo key, list, confirmation template and verified sender.', senderError: 'The sender is not verified/active in Brevo.',
    providerError: 'Brevo rejected the request. Check the account, template, sender and credits in Brevo.',
    conflict: 'The data changed. Refresh and check the latest version.', invalid: 'Check the subject, message and HTTPS link.',
    noAudience: 'No confirmed recipients. Sync newsletter subscriptions with Brevo.', reviewError: 'The campaign is locked or already dispatched. Check its report; automatic resending is disabled.',
    secretError: 'The backend cannot read the Brevo key.', listLocked: 'The list cannot be changed after the first signup.',
  },
  no: {
    saveConfig: 'Lagre oppsett',
    campaigns: 'Kampanjer', subscribers: 'Abonnenter', settings: 'Brevo-tilkobling', active: 'Bekreftet', pending: 'Venter', unsubscribed: 'Avmeldt',
    connected: 'Brevo tilkoblet', notReady: 'Brevo-oppsettet er ikke fullført. Påmeldinger lagres; utsending er ikke aktivert.',
    quota: 'Brevo Free: 300 e-poster/dag. Bekreftelser og tester bruker av kontoens kvote. Kampanjer kan bli satt på pause når kvoten er brukt opp.',
    newCampaign: 'Ny kampanje', subject: 'Emne', preheader: 'Forhåndsvisningstekst', body: 'Melding', ctaLabel: 'Knappetekst (valgfritt)', ctaUrl: 'HTTPS-lenke',
    save: 'Lagre utkast', test: 'Send test til meg', send: 'Send kampanje', preview: 'Forhåndsvis', close: 'Lukk', cancel: 'Avbryt',
    refresh: 'Oppdater', sync: 'Synkroniser Brevo', confirmations: 'Send ventende bekreftelser (maks. 20)', empty: 'Ingen kampanjer ennå.', noSubscribers: 'Ingen abonnenter på denne siden.',
    email: 'E-post', status: 'Status', date: 'Påmeldt', source: 'Kilde', unsubscribe: 'Meld av', next: 'Neste side', first: 'Første side',
    senderName: 'Avsendernavn', senderEmail: 'Bekreftet avsenderadresse', address: 'Firmaets postadresse', listId: 'ID for egen nyhetsbrevliste', templateId: 'ID for bekreftelsesmal (double opt-in)',
    apiKey: 'API-nøkkel i Secret Manager', present: 'Konfigurert', missing: 'Mangler', check: 'Kontroller avsender', brevoAccount: 'Åpne Brevo',
    saved: 'Utkast lagret.', configSaved: 'Oppsett lagret.', tested: 'Brevo godtok testen til e-postadressen din.', accepted: 'Brevo godtok kampanjen. Se rapporten for leveringsstatus.',
    synced: 'Abonnenter synkronisert.', confirmationSent: 'Bekreftelsesforespørsler godtatt:', removed: 'Adressen er avmeldt.', verified: 'Avsender bekreftet i Brevo.',
    sendTitle: 'Bekreft utsending?', sendBody: 'Bekreftede mottakere:', sendNote: 'Kun de som har meldt seg på og bekreftet nyhetsbrevet. Ingen filtrering på app-abonnement ennå.',
    unsubscribeTitle: 'Melde av denne adressen?', unsaved: 'Du har ulagrede endringer. Vil du forkaste dem?',
    draft: 'Utkast', preparing: 'Forbereder', dispatching: 'Overfører', queued: 'I kø hos Brevo', sent: 'Sendt', suspended: 'Satt på pause i Brevo',
    needs_review: 'Må kontrolleres i Brevo', in_process: 'Sender', in_review: 'Under kontroll', archive: 'Arkivert', cancelled: 'Avbrutt',
    delivered: 'Levert', uniqueViews: 'Unike åpninger', uniqueClicks: 'Unike klikk', unsubscriptions: 'Avmeldinger', report: 'Oppdater rapport',
    testedVersion: 'Testet versjon', changed: 'Ulagrede endringer', readyToTest: 'Test kreves før utsending', openBrevo: 'Se i Brevo',
    footer: 'Meld av', loading: 'Laster...', error: 'Handlingen mislyktes. Prøv igjen.',
    accessError: 'Kontoen din trenger den sikre newsletterAdmin-rettigheten. Tilgangen gis av en backend-administrator.',
    setupError: 'Koble til Brevo-nøkkel, liste, bekreftelsesmal og bekreftet avsender.', senderError: 'Avsenderen er ikke bekreftet/aktiv i Brevo.',
    providerError: 'Brevo avviste forespørselen. Kontroller konto, mal, avsender og kvote i Brevo.',
    conflict: 'Dataene har endret seg. Oppdater og kontroller siste versjon.', invalid: 'Kontroller emne, melding og HTTPS-lenke.',
    noAudience: 'Ingen bekreftede mottakere. Synkroniser påmeldingene med Brevo.', reviewError: 'Kampanjen er låst eller allerede overført. Kontroller rapporten; vi sender ikke automatisk på nytt.',
    secretError: 'Backend kan ikke lese Brevo-nøkkelen.', listLocked: 'Listen kan ikke endres etter første påmelding.',
  },
};

export function newsletterError(code, m) {
  if (code === 'newsletter_access_denied' || code === 'authentication_required') return m.accessError;
  if (code === 'brevo_not_configured') return m.setupError;
  if (code === 'sender_not_verified') return m.senderError;
  if (code?.startsWith('provider_')) return m.providerError;
  if (['draft_changed', 'audience_changed'].includes(code)) return m.conflict;
  if (['invalid_campaign', 'invalid_url', 'invalid_email', 'invalid_config'].includes(code)) return m.invalid;
  if (code === 'empty_audience') return m.noAudience;
  if (code === 'campaign_locked') return m.reviewError;
  if (code === 'test_required') return m.readyToTest;
  if (code === 'secret_unavailable') return m.secretError;
  if (code === 'list_locked') return m.listLocked;
  return m.error;
}
