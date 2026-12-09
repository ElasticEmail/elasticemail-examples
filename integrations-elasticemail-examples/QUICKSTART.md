# Send your first email from Better Auth

Five minutes from a clean clone to a Better Auth verification email in your inbox. You will run the
[Better Auth project](better-auth/): a Node.js server where Better Auth handles sign-up and sign-in,
and its email callbacks send through the Elastic Email TypeScript SDK. For Stripe receipts, follow
the [Stripe README](stripe/README.md) once this works.

## Prerequisites

- Node.js 20+
- An [Elastic Email account](https://app.elasticemail.com)
- A verified sending domain
- A mailbox you can read

## 1. Get an API key

Create one at [app.elasticemail.com](https://app.elasticemail.com/marketing/settings/new/manage-api)
and copy it. You will not be able to read it again.

Give the key only the access levels it needs: `SendHttp` is enough to send email, while the
contacts, templates and webhook examples need more. The levels per task are in
[Set the access levels](https://docs.elasticemail.com/docs/create-api-key#set-the-access-levels); creating and
managing keys is covered in [Create an API key](https://docs.elasticemail.com/docs/create-api-key).

## 2. Verify your sending domain

Add your domain in the dashboard and publish the SPF and DKIM records it shows you. `EMAIL_FROM`
must be on a verified domain.

Step by step, with the exact DNS records to publish: [How to verify your domain](https://docs.elasticemail.com/docs/verify-domain).

## 3. Install and configure

```bash
cd integrations-elasticemail-examples/better-auth
npm install
cp .env.example .env
```

Edit `.env`:

```
ELASTICEMAIL_API_KEY=your_api_key
EMAIL_FROM=Acme <hello@yourdomain.com>
BETTER_AUTH_SECRET=output_of_openssl_rand_base64_32
BETTER_AUTH_URL=http://localhost:3000
```

## 4. The callback

Better Auth creates the verification token and link; your callback only sends it. This is the core
of [`src/auth.ts`](better-auth/src/auth.ts):

```typescript
emailVerification: {
  sendOnSignUp: true,
  sendVerificationEmail: async ({ user, url, token }) => {
    void sendInBackground(
      "verify-email",
      linkEmail(user.email, "Verify your email address", "Thanks for signing up. ...", "Verify email", url, "..."),
      token,
    );
  },
},
```

`sendInBackground()` calls `emailsTransactionalPost` with an HTML and a plain-text body and an
`Idempotency-Key` built from the token. It is not awaited, as Better Auth recommends, so the response
time does not reveal whether an account exists.

## 5. Run it

```bash
npm run dev
```

In a second terminal, sign up with an address you can read:

```bash
curl -X POST http://localhost:3000/api/auth/sign-up/email \
  -H "Content-Type: application/json" \
  -d '{"name": "Jo", "email": "you@yourdomain.com", "password": "correct-horse-battery"}'
```

The server logs:

```
verify-email: sent to you@yourdomain.com - TransactionID ...
```

Check your inbox and click **Verify email**. Better Auth marks the address verified and signs you in.

## If it did not arrive

- `send ... failed (400: ...)` in the server log: the message comes straight from Elastic Email. An
  unverified `EMAIL_FROM` domain or a wrong API key are the usual causes.
- No log line: Better Auth did not call the callback, for example because the address already has
  an account. Restart the server (the example keeps users in memory) or use another address.
- More in [troubleshooting](../docs/troubleshooting.md).

## Next steps

- [Better Auth README](better-auth/README.md) - password reset and magic link emails, and moving the callbacks into your app
- [Stripe README](stripe/README.md) - receipts from a Stripe webhook, with the event id as the `Idempotency-Key`
- Everything in this section: [Integration examples](README.md)
