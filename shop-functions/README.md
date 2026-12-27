# Vaskmedmeg Shop Functions (`shop`)

Node 22 Firebase Functions codebase (`europe-west1`) powering server-side pricing, discount codes, "Happy Hour" automatic promotions (`Europe/Oslo`), bank transfer (KID mod10), and Stripe Checkout + webhooks for **Vaskmedmeg** (`ralunorvegia`).

Base URL:
`https://europe-west1-ralunorvegia.cloudfunctions.net/shopApi`

## Routes

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/promotions` | Returns active non-expired automatic promotions (with `activeNow`, `currentEndsAt`, `nextStartsAt` in `Europe/Oslo`), shipping config, public `loyalty` config summary, and `serverTime`. Never exposes discount codes. |
| `POST` | `/quote` | Server-side cart pricing with automatic promotions, optional discount code, optional `usePoints` + Firebase Auth `Authorization: Bearer <idToken>` loyalty/streak evaluation, and shipping calculation. Invalid codes return HTTP 200 with `code.valid: false` and a specific `reason`. |
| `POST` | `/checkout` | Validates customer, product availability, and inventory, re-prices strictly server-side (including verified Firebase Auth loyalty tier & points redemption), creates a `shopOrders` document and `order_created` event, and either creates a Stripe Checkout Session (`stripe` / `vipps`) or generates a 9-digit KID (`bank_transfer`, atomically deducting/awarding loyalty points). |
| `POST` | `/stripe-webhook` | Verifies Stripe signature using `stripeWebhookSecret` from `settings/privateConfig` and `req.rawBody` (rejects unverified payloads with HTTP 400). Idempotently marks orders paid on `checkout.session.completed` (updating inventory, discount `usedCount`, and user loyalty points) and cancels on `checkout.session.expired`. |

## Stripe Configuration

1. In Firestore `settings/privateConfig` (editable from `/webadmin` Settings), set:
   - `stripeSecretKey` (`sk_live_...` or `sk_test_...`)
   - `stripeWebhookSecret` (`whsec_...`)
2. In the Stripe Dashboard -> Developers -> Webhooks, add an endpoint:
   - **Endpoint URL**: `https://europe-west1-ralunorvegia.cloudfunctions.net/shopApi/stripe-webhook`
   - **Events to listen to**:
     - `checkout.session.completed`
     - `checkout.session.expired`
3. Copy the signing secret (`whsec_...`) into `settings/privateConfig.stripeWebhookSecret`.

## Local Development & Tests

```bash
cd shop-functions
npm install
npm test
```

## Deploy

Deploy the `shop` codebase and updated Firestore rules:

```bash
firebase deploy --only functions:shop,firestore:rules --project ralunorvegia
```

## Cleanup Old `us-central1` Functions

After verifying `shopApi` is live and the Stripe webhook points to the new URL, delete the legacy `us-central1` functions from the `default` codebase:

```bash
firebase functions:delete createStripeCheckoutSession stripeWebhook --region us-central1 --project ralunorvegia
```
