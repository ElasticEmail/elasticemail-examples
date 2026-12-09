# Send your first email with Bun

Five minutes from a clean clone to a delivered email, using `Bun.serve()` and the Elastic Email
TypeScript SDK. No build step and no dotenv package - Bun runs TypeScript directly and loads `.env`
on its own.

## Prerequisites

- [Bun](https://bun.sh) 1.0+
- An [Elastic Email account](https://app.elasticemail.com)
- A verified sending domain

## 1. Get an API key

Create one at [app.elasticemail.com](https://app.elasticemail.com/marketing/settings/new/manage-api)
and copy it. You will not be able to read it again.

Give the key only the access levels it needs: `SendHttp` is enough to send email, while the
contacts, templates and webhook examples need more. The levels per task are in
[Set the access levels](https://docs.elasticemail.com/docs/create-api-key#set-the-access-levels); creating and
managing keys is covered in [Create an API key](https://docs.elasticemail.com/docs/create-api-key).

## 2. Verify your sending domain

Add your domain in the dashboard and publish the SPF and DKIM records it shows you. The `From`
address must be on a verified domain.

Step by step, with the exact DNS records to publish: [How to verify your domain](https://docs.elasticemail.com/docs/verify-domain).

## 3. Install

```bash
git clone https://github.com/ElasticEmail/elasticemail-examples.git
cd elasticemail-examples/bun-elasticemail-examples/typescript   # or javascript

bun install
cp ../.env.example .env
```

In a project of your own:

```bash
bun add @elasticemail/elasticemail-client-ts-axios
```

## 4. Set your environment variables

```env
ELASTICEMAIL_API_KEY=your_api_key
EMAIL_FROM=Acme <hello@yourdomain.com>
EMAIL_TO=you@yourdomain.com
```

Bun loads `.env` into `process.env` on startup - no `dotenv` import anywhere. Full list in
[docs/environment-variables.md](../docs/environment-variables.md).

## 5. Send an email

```typescript
import { Configuration, EmailsApi } from "@elasticemail/elasticemail-client-ts-axios";

const emailsApi = new EmailsApi(new Configuration({ apiKey: process.env.ELASTICEMAIL_API_KEY }));

const { data } = await emailsApi.emailsTransactionalPost({
  Recipients: { To: [process.env.EMAIL_TO!] },
  Content: {
    From: process.env.EMAIL_FROM!,
    Subject: "Hello from Elastic Email!",
    Body: [
      { ContentType: "HTML", Content: "<h1>Welcome!</h1><p>Sent from Bun.</p>" },
      { ContentType: "PlainText", Content: "Welcome! Sent from Bun." },
    ],
  },
});

console.log("Transaction ID:", data.TransactionID);
```

Run it straight from the file, no compile step:

```bash
bun run examples/basic-send.ts     # TypeScript
bun run examples/basic-send.js     # JavaScript
```

## 6. Or run the server

The app uses `Bun.serve()` with a single `fetch` handler that routes on
`new URL(req.url).pathname`.

```bash
bun run dev
```

```bash
curl -X POST http://localhost:3000/send \
  -H "Content-Type: application/json" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Bun!"}'
```

```json
{ "success": true, "transactionId": "...", "messageId": "..." }
```

## AI assistant prompt

```
Write a Bun HTTP server in TypeScript (src/index.ts) that sends email with Elastic Email: Bun.serve() with one
fetch handler that routes on new URL(req.url).pathname. Bun loads .env on its own, so no dotenv.
Use the npm package @elasticemail/elasticemail-client-ts-axios (^4.5.0). Read the API key from
process.env.ELASTICEMAIL_API_KEY and the sender from process.env.EMAIL_FROM; never hardcode keys.
Create `new Configuration({ apiKey })` and `new EmailsApi(configuration)` once at module scope.
Routes: GET /health returns { status: "ok" }; POST /send takes { to, subject, message } (400 if one is missing)
and calls emailsApi.emailsTransactionalPost with Recipients.To = [to] and
Content = { From, Subject, Body: [{ ContentType: "HTML", Content }, { ContentType: "PlainText", Content }] }.
The From address must be a sender verified in Elastic Email.
Forward an incoming Idempotency-Key header as the second argument of emailsTransactionalPost (a new randomUUID() if absent).
Return { success, transactionId, messageId } from data.TransactionID and data.MessageID, or { error } with the
API status on failure (err.response.data.Error).
GET and POST /webhook verify the Elastic Email signature when process.env.ELASTICEMAIL_WEBHOOK_SECRET is set:
X-ElasticEmail-Signature holds comma-separated v1=<hex> entries, each the hex HMAC-SHA256 (node:crypto, key = the
secret) of `${X-ElasticEmail-Timestamp}\n${METHOD}\n${url.pathname + url.search}\n${raw body}`, with the raw body read before
parsing; reject timestamps more than 300 s off, compare with crypto.timingSafeEqual, answer 401 on failure, then
read the event from the JSON body (POST) or the query (GET). Without the secret it checks ?token= against
ELASTICEMAIL_WEBHOOK_TOKEN with a constant-time compare and answers 401 on mismatch. Log the status field.
```

## Next steps

18 standalone examples live in `examples/`:

```bash
bun run examples/batch-send.ts        # one call, personalized per recipient
bun run examples/with-attachments.ts  # base64 file attachment
bun run examples/with-template.ts     # hosted template + merge values
bun run examples/webhooks.ts          # signed webhook: create, list, rotate secret, delete
```

| Do this | Read |
|---|---|
| Understand transactional vs bulk | [Sending email](../docs/sending-email.md) |
| Attach files or embed images | [Attachments](../docs/attachments.md) |
| React to opens, clicks and bounces | [Webhooks](../docs/webhooks.md) |
| Handle API failures properly | [Error handling](../docs/error-handling.md) |
| Every example and route | [README.md](README.md) |
