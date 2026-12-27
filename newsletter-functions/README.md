# Newsletter / Brevo Free

Separate Node 22 Firebase codebase. This does not deploy or edit mobile app functions.
Website signups are saved even before Brevo is configured. They stay **pending**;
no marketing campaign includes them before confirmation.

## First-Time Setup

1. Create a Brevo Free account. Verify the sender address and authenticate the
   sending domain in Brevo. Keep existing mailbox MX records unchanged.
2. Create an empty, dedicated newsletter list. Do not reuse a customer/app-user
   list. Enter its ID in Webadmin > Newsletter > Brevo connection.
3. Configure and activate a Brevo double opt-in email template for the
   `POST /v3/contacts/doubleOptinConfirmation` API. Its confirmation button must
   use Brevo's actual opt-in mechanism, not a plain link to our website.
   Enter the template ID in webadmin. Test the confirmation flow with an address
   you own before enabling a campaign. The API's `redirectionUrl` is the page
   shown **after** confirmation, not evidence of consent by itself.
4. Enter the verified sender, name, and real business postal address in webadmin.
5. Store the API key with the interactive secret prompt, never in chat,
   a `VITE_` variable, source control, or Firestore settings:

```sh
firebase functions:secrets:set BREVO_API_KEY --project ralunorvegia
gcloud secrets add-iam-policy-binding BREVO_API_KEY \
  --project=ralunorvegia \
  --member=serviceAccount:ralunorvegia@appspot.gserviceaccount.com \
  --role=roles/secretmanager.secretAccessor
```

The function reads the secret at runtime and caches it for one minute. No
placeholder key is deployed. If a custom function service account is configured,
grant access to that account instead. Check `serviceAccountEmail` with:

```sh
gcloud functions describe newsletterApi --region=europe-west1 \
  --project=ralunorvegia --format='value(serviceAccountEmail)'
```

6. Grant newsletter access to an existing administrator using an authorized
   `gcloud` login. This preserves existing custom claims:

```sh
cd newsletter-functions
node scripts/grant-admin.js ADMIN_EMAIL
```

7. Refresh webadmin, check the sender, and send pending confirmations (20 per
   action). Subscribers confirm with Brevo. **Sync Brevo** reconciles their
   status; sending also synchronizes automatically. Save a draft and send a test
   to your own administrator address before confirming a bulk send.

## Behavior and Limits

- Brevo Free allows 300 email sends/day, shared with confirmations and tests.
  Brevo applies its account quota; the UI does not claim delivery on acceptance.
  Suspended campaigns must be resumed in Brevo after the daily allowance resets.
  The webadmin provides a Brevo link and actual provider report/status.
- Free-plan Brevo branding is not disabled. Every campaign includes an
  unsubscribe link. Brevo handles global/list blocklists; refresh/sync reflects
  them locally. Unknown contacts in Brevo are not imported into our subscriber
  collection or copied into campaign audiences.
- Current implementation supports up to 10,000 newsletter records for audience
  reconciliation, paginates subscriber display (50/page), and shows 40 recent
  campaigns. It fails closed above the reconciliation limit rather than sending
  a partial/unverified audience. Add background/batched reconciliation before
  exceeding that size.
- There is no mobile paid-subscription filter yet. No mobile users are imported.
- Draft versions, required test sends, transaction locks, and ambiguous-send
  states prevent an automatic double send. A stuck `preparing`, `dispatching`,
  or `needs_review` campaign requires operator verification in Brevo, not a
  blind retry. Never change status to draft without checking provider delivery.
- Contact deletion/erasure requests are currently handled by an operator in
  both Firestore and Brevo. Admin unsubscribe retains a suppression record.
- Public signups require explicit consent, normalize/deduplicate addresses,
  use a honeypot, a per-IP hourly limiter (hashed IP only), and a 30-minute
  per-address cooldown. Configure Firestore TTL for the `expiresAt` field in
  `newsletterLimits` if cleanup is desired. App Check/CAPTCHA can be added if
  abuse volume warrants it; CORS is not an abuse-prevention boundary.
- Newsletter collections are server-only. No shared Firestore rules were
  changed. Endpoints require Firebase Auth plus both a current administrator
  profile and a trusted `newsletterAdmin` custom claim. Profile role alone is
  deliberately insufficient for email-sending authority.

## Checks and Deployment

```sh
cd newsletter-functions
npm ci
npm test
cd ..
firebase deploy --only functions:newsletter --project ralunorvegia
firebase deploy --only hosting:site,hosting:webadmin --project ralunorvegia
```

Do not use a blanket functions deployment for this change. Local frontend
overrides can use `VITE_NEWSLETTER_API_URL`; the default points to the deployed
newsletter function. Provider requests are never made from the browser.

## References

- [Brevo Free limits](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan)
- [Brevo API double opt-in](https://developers.brevo.com/reference/create-doi-contact)
- [Create a campaign](https://developers.brevo.com/reference/create-email-campaign)
- [Campaign reports](https://developers.brevo.com/reference/get-email-campaign)
- [Resume a suspended campaign](https://help.brevo.com/hc/en-us/articles/4411394977810-Send-to-new-contacts-resend-resume-duplicate-and-archive-email-campaigns)
