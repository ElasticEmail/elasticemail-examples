# Send your first email with Fastify

Five minutes from a clean clone to a delivered email, using a Fastify 5 server on Node.js and the
Elastic Email TypeScript SDK (`@elasticemail/elasticemail-client-ts-axios`).

## Prerequisites

- Node.js 20+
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

Add your domain in the dashboard and publish the SPF and DKIM records it shows you. Every email has
to come from an address on a verified domain - there is no shared sandbox sender.

Step by step, with the exact DNS records to publish: [How to verify your domain](https://docs.elasticemail.com/docs/verify-domain).

## 3. Install

```bash
git clone https://github.com/ElasticEmail/elasticemail-examples.git
cd elasticemail-examples/fastify-elasticemail-examples/typescript   # or javascript

npm install
cp ../.env.example .env
```

In a project of your own:

```bash
npm install fastify @fastify/formbody @elasticemail/elasticemail-client-ts-axios dotenv
```

## 4. Set your environment variables

Edit `.env`:

```env
ELASTICEMAIL_API_KEY=your_api_key
EMAIL_FROM=Acme <hello@yourdomain.com>
EMAIL_TO=you@yourdomain.com
```

Full list in [docs/environment-variables.md](../docs/environment-variables.md).

## 5. Send an email

The shortest possible version - this is `examples/basic-send.ts`:

```typescript
import "dotenv/config";
import { Configuration, EmailsApi } from "@elasticemail/elasticemail-client-ts-axios";

const emailsApi = new EmailsApi(new Configuration({ apiKey: process.env.ELASTICEMAIL_API_KEY }));

const { data } = await emailsApi.emailsTransactionalPost({
  Recipients: { To: [process.env.EMAIL_TO!] },
  Content: {
    From: process.env.EMAIL_FROM!,
    Subject: "Hello from Elastic Email!",
    Body: [
      { ContentType: "HTML", Content: "<h1>Welcome!</h1><p>Sent from Fastify.</p>" },
      { ContentType: "PlainText", Content: "Welcome! Sent from Fastify." },
    ],
  },
});

console.log("Transaction ID:", data.TransactionID);
```

Run it:

```bash
npx tsx examples/basic-send.ts     # TypeScript
node examples/basic-send.js        # JavaScript
```

## 6. Or run the server

```bash
npm run dev
```

```bash
curl -X POST http://localhost:3000/send \
  -H "Content-Type: application/json" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Fastify!"}'
```

```json
{ "success": true, "transactionId": "...", "messageId": "..." }
```

The route in `src/index.ts`:

```typescript
app.post("/send", async (req, reply) => {
  const { to, subject, message } = (req.body ?? {}) as Fields;
  if (!to || !subject || !message) {
    return reply.status(400).send({ error: "Missing required fields: to, subject, message" });
  }

  try {
    const { data } = await emailsApi.emailsTransactionalPost({
      Recipients: { To: [to] },
      Content: {
        From: from,
        Subject: subject,
        Body: [{ ContentType: "HTML", Content: `<p>${message}</p>` }],
      },
    });
    return { success: true, transactionId: data.TransactionID, messageId: data.MessageID };
  } catch (err) {
    const { status, message: error } = apiError(err);
    return reply.status(status).send({ error });
  }
});
```

## AI assistant prompt

```
Write a Fastify 5 server in TypeScript (src/index.ts, run with tsx) that sends email with Elastic Email, using the
npm package @elasticemail/elasticemail-client-ts-axios (^4.5.1), @fastify/formbody and `import "dotenv/config"`.
Read the API key from process.env.ELASTICEMAIL_API_KEY and the sender from process.env.EMAIL_FROM; never hardcode keys.
Create `new Configuration({ apiKey })` and `new EmailsApi(configuration)` once at module scope, and register
app.addContentTypeParser("application/json", { parseAs: "string" }, ...) that keeps the raw text on req.rawBody.
Routes: GET /health returns { status: "ok" }; POST /send takes { to, subject, message } (400 if one is missing)
and calls emailsApi.emailsTransactionalPost with Recipients.To = [to] and
Content = { From, Subject, Body: [{ ContentType: "HTML", Content }, { ContentType: "PlainText", Content }] }.
The From address must be a sender verified in Elastic Email.
Forward an incoming Idempotency-Key header (req.headers["idempotency-key"]) as the second argument of
emailsTransactionalPost (a new randomUUID() if absent).
Return { success, transactionId, messageId } from data.TransactionID and data.MessageID, or { error } with the
API status on failure (err.response.data.Error).
app.route({ method: ["GET", "POST"], url: "/webhook" }) verifies the Elastic Email signature when
process.env.ELASTICEMAIL_WEBHOOK_SECRET is set:
X-ElasticEmail-Signature holds comma-separated v1=<hex> entries, each the hex HMAC-SHA256 (node:crypto, key = the
secret) of `${X-ElasticEmail-Timestamp}\n${METHOD}\n${req.url}\n${raw body}`, with the raw body read before
parsing; reject timestamps more than 300 s off, compare with crypto.timingSafeEqual, answer 401 on failure, then
read the event from the JSON body (POST) or the query (GET). Without the secret it checks ?token= against
ELASTICEMAIL_WEBHOOK_TOKEN with a constant-time compare and answers 401 on mismatch. Log the status field.
```

## Next steps

There are 18 standalone examples in `examples/`. Run any of them the same way:

```bash
npx tsx examples/batch-send.ts            # one call, personalized per recipient
npx tsx examples/with-attachments.ts      # base64 file attachment
npx tsx examples/with-template.ts         # hosted template + merge values
npx tsx examples/scheduled-send.ts        # delayed delivery
npx tsx examples/webhooks.ts              # signed webhook: create, list, rotate secret, delete
```

| Do this | Read |
|---|---|
| Understand transactional vs bulk | [Sending email](../docs/sending-email.md) |
| Receive delivery events | [Webhooks](../docs/webhooks.md) |
| Receive email, not just send it | [Inbound email](../docs/inbound-email.md) |
| Handle API failures properly | [Error handling](../docs/error-handling.md) |
| Every example and route | [README.md](README.md) |
