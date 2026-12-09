# Send Email from Better Auth - Elastic Email API

Send Better Auth's emails through the Elastic Email [Email API](https://elasticemail.com/email-api): the sign-up verification link, the password reset link and the magic sign-in link. Each of the three Better Auth callbacks builds an HTML and a plain-text message and sends it with `emailsTransactionalPost` from the TypeScript SDK `@elasticemail/elasticemail-client-ts-axios`, without making the auth request wait for the send. The project is a plain Node.js server with an in-memory database, so it runs with nothing else installed.

> Part of the [Elastic Email integration examples](../README.md). New here? The [integrations quickstart](../QUICKSTART.md) walks through this project step by step.

**Versions:** Elastic Email REST API v4 · SDK `@elasticemail/elasticemail-client-ts-axios@4.5.0` · Node.js 20+ · Better Auth 1.7 (`better-auth/node` handler, `magicLink` plugin)

## Prerequisites

- Node.js 20+
- An Elastic Email account with a verified sender domain ([How to verify your domain](https://docs.elasticemail.com/docs/verify-domain))
- An API key from [app.elasticemail.com](https://app.elasticemail.com/marketing/settings/new/manage-api) with the `SendHttp` access level ([API settings](https://docs.elasticemail.com/docs/create-api-key))
- A mailbox you can read, to receive the links

## 1. Install

```bash
cd integrations-elasticemail-examples/better-auth
npm install
cp .env.example .env
```

## 2. Configure

Fill in `.env`:

| Variable | Value |
|---|---|
| `ELASTICEMAIL_API_KEY` | Your Elastic Email API key |
| `EMAIL_FROM` | A sender on your verified domain, e.g. `Acme <hello@yourdomain.com>` |
| `BETTER_AUTH_SECRET` | A random string of at least 32 characters: `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | The public URL of the server. The links in the emails point here. Locally `http://localhost:3000` |
| `PORT` | Optional. Defaults to `3000` |

There is no `EMAIL_TO`: each email goes to the address the user signed up with.

## 3. Send Better Auth's emails with Elastic Email

[`src/auth.ts`](src/auth.ts) gives Better Auth one callback per email. Better Auth creates the token and the link; the callback only sends it:

```typescript
export const auth = betterAuth({
  database: memoryAdapter({ user: [], session: [], account: [], verification: [] }),

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    sendResetPassword: async ({ user, url, token }) => {
      void sendInBackground("reset-password", linkEmail(user.email, "Reset your password", ..., url, ...), token);
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url, token }) => {
      void sendInBackground("verify-email", linkEmail(user.email, "Verify your email address", ..., url, ...), token);
    },
  },

  plugins: [
    magicLink({
      sendMagicLink: async ({ email, url, token }) => {
        void sendInBackground("magic-link", linkEmail(email, "Your sign-in link", ..., url, ...), token);
      },
    }),
  ],
});
```

[`src/email.ts`](src/email.ts) does the sending:

```typescript
const emailsApi = new EmailsApi(new Configuration({ apiKey: process.env.ELASTICEMAIL_API_KEY }));

await emailsApi.emailsTransactionalPost(
  {
    Recipients: { To: [message.to] },
    Content: {
      From: process.env.EMAIL_FROM,
      Subject: message.subject,
      Body: [
        { ContentType: "HTML", Content: message.html },
        { ContentType: "PlainText", Content: message.text },
      ],
    },
  },
  idempotencyKey,
);
```

- **The send is not awaited.** Better Auth's docs ask for this: if requesting a reset link took longer for an address that has an account, the response time would tell an attacker which addresses are registered. `sendInBackground()` starts the send, returns at once and logs the `TransactionID` or the API's error.
- **One `Idempotency-Key` per email**, built from a SHA-256 hash of Better Auth's one-time token, so a retried send of the same link is delivered once and the token itself never appears in a header or a log.
- **Text is escaped.** The HTML body escapes `<`, `>`, `&`, quotes and braces. Elastic Email reads `{...}` in content as template syntax.

[`src/server.ts`](src/server.ts) mounts Better Auth on a `node:http` server with `toNodeHandler(auth)` at `/api/auth/*`, plus `GET /health`.

## 4. Run the server

```bash
npm run dev
```

```
Better Auth on http://localhost:3000/api/auth
```

## 5. Sign up and verify the address

Use an address you can read:

```bash
curl -X POST http://localhost:3000/api/auth/sign-up/email \
  -H "Content-Type: application/json" \
  -d '{"name": "Jo", "email": "you@yourdomain.com", "password": "correct-horse-battery"}'
```

The server logs `verify-email: sent to you@yourdomain.com - TransactionID ...`. Because `requireEmailVerification` is on, signing in now answers `EMAIL_NOT_VERIFIED`. Open the email and click **Verify email**: Better Auth marks the address as verified and, with `autoSignInAfterVerification`, signs the user in.

## 6. Reset the password

```bash
curl -X POST http://localhost:3000/api/auth/request-password-reset \
  -H "Content-Type: application/json" \
  -d '{"email": "you@yourdomain.com", "redirectTo": "http://localhost:3000/reset-password"}'
```

The answer is the same whether or not the address has an account. If it does, the reset email arrives. Its link goes to Better Auth, which checks the token and redirects to `redirectTo?token=...`. Your reset page then posts the new password:

```bash
curl -X POST http://localhost:3000/api/auth/reset-password \
  -H "Content-Type: application/json" \
  -d '{"newPassword": "a-new-long-password", "token": "<token from the redirect>"}'
```

This example has no reset page, so the redirect ends on a 404; copy the `token` from the address bar.

## 7. Sign in with a magic link

```bash
curl -X POST http://localhost:3000/api/auth/sign-in/magic-link \
  -H "Content-Type: application/json" \
  -d '{"email": "you@yourdomain.com"}'
```

The **Sign in** link in the email works once and expires after 5 minutes (the plugin's default `expiresIn`). An unknown address gets an account on first use unless you set `disableSignUp: true` on the plugin.

## Use it in your app

- Copy `src/email.ts` and the three callbacks from `src/auth.ts` into your Better Auth config. Keep your own `database` adapter; the in-memory one loses every user on restart.
- On the client, the same flows are `authClient.signUp.email()`, `authClient.requestPasswordReset()` and `authClient.signIn.magicLink()` (the last one needs `magicLinkClient()` in the client's plugins).
- On a serverless platform the function can stop as soon as the response is sent. Pass the promise from `sendInBackground()` to the platform's `waitUntil()` (Vercel, Cloudflare Workers, Netlify) so the send finishes.

## If an email did not arrive

- `send ... failed (400: ...)` in the server log: the message is Elastic Email's. An `EMAIL_FROM` on an unverified domain, or an API key without `SendHttp`, are the usual causes.
- No log line at all: Better Auth did not call the callback. A sign-up for an address that already has an account, or a reset request for an unknown address, sends nothing. Restarting the server clears the in-memory users.
- The link points at the wrong host: set `BETTER_AUTH_URL` to the URL the user can reach.
- More in [troubleshooting](../../docs/troubleshooting.md).

## AI assistant prompt

```
Configure Better Auth (npm package better-auth, version 1.x, TypeScript, Node.js 20 ESM) to send its
emails through Elastic Email. Use the npm package @elasticemail/elasticemail-client-ts-axios (version
4.x): new EmailsApi(new Configuration({ apiKey: process.env.ELASTICEMAIL_API_KEY })) and
emailsApi.emailsTransactionalPost(message, idempotencyKey) with Recipients.To = [to] and Content =
{ From: process.env.EMAIL_FROM, Subject, Body: [{ ContentType: "HTML", Content }, { ContentType:
"PlainText", Content }] }. In betterAuth({...}) set emailAndPassword: { enabled: true,
requireEmailVerification: true, sendResetPassword: async ({ user, url, token }) => ... },
emailVerification: { sendOnSignUp: true, autoSignInAfterVerification: true, sendVerificationEmail:
async ({ user, url, token }) => ... }, and plugins: [magicLink({ sendMagicLink: async ({ email, url,
token }) => ... })] from "better-auth/plugins". In each callback, do not await the send (start it with
void and log the result or err.response.data.Error) so response time does not reveal which accounts
exist. Use `${kind}-${sha256(token)}` as the idempotency key. HTML-escape every value in the HTML body,
including { and } (Elastic Email template syntax), and strip braces from the plain-text body. The
From address must be on a domain verified in Elastic Email. Never hardcode keys.
```

## Resources

- [Elastic Email Email API](https://elasticemail.com/email-api) - REST API and SMTP relay overview, features and plans
- [Better Auth: email and password](https://www.better-auth.com/docs/authentication/email-password)
- [Better Auth: email verification](https://www.better-auth.com/docs/concepts/email)
- [Better Auth: magic link plugin](https://www.better-auth.com/docs/plugins/magic-link)
- [Elastic Email TypeScript SDK](https://github.com/ElasticEmail/elasticemail-ts-axios)
- [Elastic Email API Reference](https://docs.elasticemail.com/docs/api-reference/v4)

## License

MIT
