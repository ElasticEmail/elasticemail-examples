# Send Email from Stripe Webhooks - Elastic Email API

A Stripe webhook handler that sends a payment receipt through the Elastic Email [Email API](https://elasticemail.com/email-api) when a Checkout Session is paid, and a "payment failed" email when an invoice payment fails. It is an Express 5 server on Node.js: the `stripe` package verifies the `Stripe-Signature` header against the raw request body with `stripe.webhooks.constructEvent`, and `emailsTransactionalPost` from the TypeScript SDK `@elasticemail/elasticemail-client-ts-axios` sends the email with the Stripe event id as its `Idempotency-Key`, so an event that Stripe delivers twice sends one email.

> Part of the [Elastic Email integration examples](../README.md). New here? The [integrations quickstart](../QUICKSTART.md) gets a Better Auth server sending its first email; this project follows the same setup.

**Versions:** Elastic Email REST API v4 · SDK `@elasticemail/elasticemail-client-ts-axios@4.5.0` · Node.js 20+ · `stripe` 23 · Express 5

## Prerequisites

- Node.js 20+
- An Elastic Email account with a verified sender domain ([How to verify your domain](https://docs.elasticemail.com/docs/verify-domain))
- An API key from [app.elasticemail.com](https://app.elasticemail.com/marketing/settings/new/manage-api) with the `SendHttp` access level ([API settings](https://docs.elasticemail.com/docs/create-api-key))
- A Stripe account in test mode and the [Stripe CLI](https://docs.stripe.com/stripe-cli), logged in with `stripe login`

## 1. Install

```bash
cd integrations-elasticemail-examples/stripe
npm install
cp .env.example .env
```

## 2. Configure

Fill in `.env`:

| Variable | Value |
|---|---|
| `ELASTICEMAIL_API_KEY` | Your Elastic Email API key |
| `EMAIL_FROM` | A sender on your verified domain, e.g. `Acme <hello@yourdomain.com>` |
| `STRIPE_SECRET_KEY` | Your Stripe test secret key, `sk_test_...` (Developers > API keys) |
| `STRIPE_WEBHOOK_SECRET` | The endpoint's signing secret, `whsec_...`. Locally it comes from `stripe listen` in step 4 |
| `PORT` | Optional. Defaults to `3000` |

There is no `EMAIL_TO`: each email goes to the customer's address from the Stripe event.

## 3. The webhook handler

[`src/server.ts`](src/server.ts) verifies the event, picks the email for it and sends it:

```typescript
app.post("/webhook", express.raw({ type: "application/json" }), async (req, res) => {
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"] ?? "", webhookSecret);
  } catch (err) {
    res.status(400).json({ error: "Invalid signature" });
    return;
  }

  const message = emailFor(event); // checkout.session.completed, ...async_payment_succeeded, invoice.payment_failed
  if (!message) {
    res.json({ received: true });
    return;
  }

  try {
    await sendEmail(message, `stripe-${event.id}`);
    res.json({ received: true });
  } catch (err) {
    const { retryable, message: error } = classifyError(err);
    res.status(retryable ? 500 : 200).json(retryable ? { error } : { received: true, error });
  }
});
```

- **Raw body.** `express.raw()` keeps the bytes Stripe signed. With `express.json()` in front of this route the signature check fails, because the body is parsed and re-serialized.
- **Which events send what.** `checkout.session.completed` sends a receipt with the total and the session id, unless `payment_status` is `unpaid`: bank debits and other delayed methods complete the session before the money arrives, and their receipt goes out on `checkout.session.async_payment_succeeded` instead. `invoice.payment_failed` sends a "payment failed" email with the amount due and a link to the hosted invoice page. Events without a customer email, and all other event types, are acknowledged and skipped.
- **The recipient** is `customer_details.email` (or `customer_email`) on the session, and `customer_email` on the invoice.

[`src/email.ts`](src/email.ts) holds `sendEmail()`, one `emailsTransactionalPost` with an HTML and a plain-text body, and `classifyError()`.

## 4. Forward Stripe events to your machine

In one terminal, start the server:

```bash
npm run dev
```

In a second terminal, forward the three events to it:

```bash
stripe listen \
  --events checkout.session.completed,checkout.session.async_payment_succeeded,invoice.payment_failed \
  --forward-to localhost:3000/webhook
```

`stripe listen` prints `Your webhook signing secret is 'whsec_...'`. Put that value in `STRIPE_WEBHOOK_SECRET` in `.env`; `npm run dev` restarts the server when you save.

## 5. Trigger a test payment

In a third terminal, complete a test Checkout Session with an address you can read as the customer email:

```bash
stripe trigger checkout.session.completed \
  --add checkout_session:customer_email=you@yourdomain.com
```

The server logs:

```
checkout.session.completed evt_...: sent to you@yourdomain.com - TransactionID ..., MessageID ...
```

Check your inbox. To try the failed-payment email:

```bash
stripe trigger invoice.payment_failed --add customer:email=you@yourdomain.com
```

To see a redelivery, run `stripe events resend evt_...` with the event id from the log, or resend the event from the Stripe dashboard. The log says `already sent by an earlier delivery` with the same `TransactionID`, and no second email arrives.

## Retries never send twice

Stripe delivers an event again when your endpoint does not answer with a 2xx in time, and it can deliver the same event more than once even when it does. Every delivery of one event carries the same `event.id`, so the handler uses `stripe-${event.id}` as the `Idempotency-Key`. If an earlier delivery already reached Elastic Email, the API returns that send's stored response with `Idempotency-Replayed: true` instead of sending a second copy. The message is built only from the event, so every delivery sends identical bytes; a key reused with a different body would be a 422.

Elastic Email keeps idempotency keys for 24 hours. Stripe keeps retrying a failing endpoint for up to three days, so a redelivery after a day can send again. If that matters, also record `event.id` in your database once the send succeeds and skip events you have already handled.

What the handler answers decides whether Stripe tries again:

| Send result | Answer | Why |
|---|---|---|
| Sent, or replayed | 200 | Done. |
| No response, 409, 429 or 5xx | 500 | Temporary. Stripe delivers the event again later, with the same key. |
| Any other 4xx (bad key, unverified sender, suppressed recipient, 422) | 200, error logged | The same request fails the same way. Retrying for three days only fills the log; fix the cause. |
| Bad signature | 400 | Not from Stripe, or the body was changed on the way. |

Status codes and their usual causes are in [Error handling](../../docs/error-handling.md).

## Deploy

1. Run the server anywhere that runs Node.js and is reachable over HTTPS.
2. In the Stripe dashboard, add a webhook endpoint at `https://<your-host>/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `invoice.payment_failed`.
3. Set `STRIPE_WEBHOOK_SECRET` on the server to that endpoint's signing secret (it differs from the one `stripe listen` prints), plus `STRIPE_SECRET_KEY`, `ELASTICEMAIL_API_KEY` and `EMAIL_FROM`.

## Notes

- **Answer quickly.** One API call fits easily within Stripe's timeout. If a handler does more (PDF receipts, several emails, database work), store the event and send from a background job; see the [background job examples](../../queues-elasticemail-examples/).
- **Amounts** are in the currency's smallest unit. `formatAmount()` divides by 100, or by 1 for Stripe's zero-decimal currencies (JPY, KRW, ...) and 1000 for its three-decimal ones (BHD, KWD, ...), following [Stripe's currency list](https://docs.stripe.com/currencies).
- **Line items** are not in the `checkout.session.completed` payload. To list them in the receipt, call `stripe.checkout.sessions.listLineItems(session.id)`. The result must be the same on every delivery, or the retry gets a 422.
- **Stripe's own receipts.** Stripe can email receipts itself (Settings > Customer emails). Turn those off if this handler sends yours, or customers get two.

## AI assistant prompt

```
Write a Stripe webhook handler (TypeScript, Node.js 20 ESM, Express 5, npm package stripe 23.x) that
sends email through Elastic Email. Mount POST /webhook with express.raw({ type: "application/json" })
and verify with stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"],
process.env.STRIPE_WEBHOOK_SECRET); answer 400 when it throws. On checkout.session.completed (skip
when session.payment_status === "unpaid") and checkout.session.async_payment_succeeded, send a
receipt to session.customer_details?.email ?? session.customer_email with amount_total formatted from
the smallest currency unit. On invoice.payment_failed, send a "payment failed" email to
invoice.customer_email with amount_due and hosted_invoice_url. Use the npm package
@elasticemail/elasticemail-client-ts-axios (version 4.x): new EmailsApi(new Configuration({ apiKey:
process.env.ELASTICEMAIL_API_KEY })) and emailsApi.emailsTransactionalPost(message, `stripe-${event.id}`)
with Recipients.To = [to] and Content = { From: process.env.EMAIL_FROM, Subject, Body: [{ ContentType:
"HTML", Content }, { ContentType: "PlainText", Content }] }. The second argument is the Idempotency-Key,
so Stripe redeliveries of one event send one email; build the body only from the event. If the send
fails with no response, 409, 429 or 5xx answer 500 so Stripe retries; on any other 4xx log
err.response.data.Error and answer 200. HTML-escape every value, including { and }. Never hardcode keys.
```

## Resources

- [Elastic Email Email API](https://elasticemail.com/email-api) - REST API and SMTP relay overview, features and plans
- [Stripe: receive events in your webhook endpoint](https://docs.stripe.com/webhooks)
- [Stripe: fulfill Checkout orders](https://docs.stripe.com/checkout/fulfillment)
- [Stripe CLI](https://docs.stripe.com/stripe-cli)
- [Elastic Email TypeScript SDK](https://github.com/ElasticEmail/elasticemail-ts-axios)
- [Elastic Email API Reference](https://docs.elasticemail.com/docs/api-reference/v4)

## License

MIT
