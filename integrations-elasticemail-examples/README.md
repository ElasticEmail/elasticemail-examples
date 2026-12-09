# Integration Email Examples - Elastic Email

Send the emails another library or service triggers through the Elastic Email [Email API](https://elasticemail.com/email-api). Each project here plugs the TypeScript SDK `@elasticemail/elasticemail-client-ts-axios` into the place where that tool hands you an email to deliver: Better Auth's verification, password reset and magic link callbacks, and a Stripe webhook that sends receipts. Both are small Node.js servers you can run locally in a few minutes.

> **First time here?** The [integrations quickstart](QUICKSTART.md) gets Better Auth sending its first verification email.
> For the concepts behind sending, see the [Elastic Email guides](../docs/README.md).

## Projects

| Folder | Integrates | What sends email | Idempotency-Key from | Run and test locally |
|---|---|---|---|---|
| [better-auth](better-auth/) | [Better Auth](https://www.better-auth.com) 1.7 | `sendVerificationEmail`, `sendResetPassword`, the `magicLink` plugin's `sendMagicLink` | a SHA-256 hash of Better Auth's one-time token | `npm run dev`, then `curl` the `/api/auth` routes |
| [stripe](stripe/) | [Stripe](https://docs.stripe.com/webhooks) webhooks (`stripe` 23) | `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.payment_failed` | the Stripe event id | `stripe listen --forward-to localhost:3000/webhook`, then `stripe trigger` |

Every project has the same layout:

```
src/email.ts     sendEmail(): one emailsTransactionalPost with an HTML and a plain-text body
src/server.ts    the HTTP server and the integration's hook
.env.example     configuration
```

## What they have in common

- **One transactional send per email**, with `From` set to `EMAIL_FROM` and both an HTML and a plain-text body. The recipient comes from the integration (the user who signed up, the Stripe customer), so there is no `EMAIL_TO`.
- **An `Idempotency-Key` that is the same every time the same email is sent.** Stripe delivers an event again when it is not sure you got it; the key built from the event id makes the second send return the first one's result instead of a second email. See [Retrying safely](../docs/sending-email.md#retrying-safely-idempotency-key).
- **Escaped content.** Values from users and events are HTML-escaped, braces included: Elastic Email reads `{...}` in message content as template syntax.
- **Errors carry Elastic Email's message.** A failed send logs the API status and `err.response.data.Error`, which names the cause (an unverified sender, a bad key). See [Error handling](../docs/error-handling.md).

## Environment variables

```
ELASTICEMAIL_API_KEY    API key with the SendHttp access level
EMAIL_FROM              sender on a verified domain, e.g. Acme <hello@yourdomain.com>
BETTER_AUTH_SECRET      better-auth only, random string of 32+ characters
BETTER_AUTH_URL         better-auth only, public URL of the server (the links in the emails)
STRIPE_SECRET_KEY       stripe only, sk_test_... or sk_live_...
STRIPE_WEBHOOK_SECRET   stripe only, the endpoint's signing secret, whsec_...
PORT                    optional, default 3000
```

Each folder has its own `.env.example`. The full list for the repository is in [Environment variables](../docs/environment-variables.md).

## Prerequisites

- Node.js 20+
- An Elastic Email account with a verified sender domain ([How to verify your domain](https://docs.elasticemail.com/docs/verify-domain))
- An API key from [app.elasticemail.com](https://app.elasticemail.com/marketing/settings/new/manage-api) ([API settings](https://docs.elasticemail.com/docs/create-api-key))
- For Stripe: a Stripe account in test mode and the [Stripe CLI](https://docs.stripe.com/stripe-cli)

## Checking a change

```bash
cd better-auth   # or stripe
npm install
npm run typecheck
```

## Resources

- [Elastic Email Email API](https://elasticemail.com/email-api) - REST API and SMTP relay overview, features and plans
- [Elastic Email TypeScript SDK](https://github.com/ElasticEmail/elasticemail-ts-axios)
- [Elastic Email API Reference](https://docs.elasticemail.com/docs/api-reference/v4)
- [Better Auth docs](https://www.better-auth.com/docs)
- [Stripe webhooks](https://docs.stripe.com/webhooks)
- Questions about your account: use the chat widget on [elasticemail.com](https://elasticemail.com)

## License

MIT
