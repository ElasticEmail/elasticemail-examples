# Send your first email with Node.js

Five minutes from a clean clone to a delivered email, using plain Node.js and the Elastic Email
TypeScript SDK. You won't need a framework.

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
cd elasticemail-examples/nodejs-elasticemail-examples/typescript   # or javascript

npm install
cp ../.env.example .env
```

In a project of your own:

```bash
npm install @elasticemail/elasticemail-client-ts-axios dotenv
```

On Node.js 20.6+ you can drop `dotenv` and run scripts with `node --env-file=.env` instead.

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
      { ContentType: "HTML", Content: "<h1>Welcome!</h1><p>Sent from Node.js.</p>" },
      { ContentType: "PlainText", Content: "Welcome! Sent from Node.js." },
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
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Node.js!"}'
```

```json
{ "success": true, "transactionId": "...", "messageId": "..." }
```

The server in `src/index.ts` is `node:http` with no framework. The request handler routes on method
and path, and `/send` looks like this:

```typescript
const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const rawBody = req.method === "GET" ? "" : await readRawBody(req); // kept for webhook signatures
  const body = parseBody(rawBody, req.headers["content-type"]); // JSON or form-encoded

  switch (`${req.method} ${url.pathname}`) {
    case "GET /health":
      return sendJson(res, 200, { status: "ok" });
    case "POST /send":
      return await send(res, body);
    // ... /webhook, /inbound, /double-optin/*
  }
});

const send = async (res, { to, subject, message }) => {
  if (!to || !subject || !message) {
    return sendJson(res, 400, { error: "Missing required fields: to, subject, message" });
  }

  try {
    const { data } = await emailsApi.emailsTransactionalPost({
      Recipients: { To: [to] },
      Content: { From: from, Subject: subject, Body: [{ ContentType: "HTML", Content: `<p>${message}</p>` }] },
    });
    sendJson(res, 200, { success: true, transactionId: data.TransactionID, messageId: data.MessageID });
  } catch (err) {
    const { status, message: error } = apiError(err);
    sendJson(res, status, { error });
  }
};
```

## AI assistant prompt

```
Write a plain Node.js HTTP server in TypeScript (src/index.ts, node:http createServer, no framework, run with tsx)
that sends email with Elastic Email. Use the npm package @elasticemail/elasticemail-client-ts-axios (^4.5.1) and
load .env with `import "dotenv/config"`. Read the API key from process.env.ELASTICEMAIL_API_KEY and the sender
from process.env.EMAIL_FROM; never hardcode keys.
Create `new Configuration({ apiKey })` and `new EmailsApi(configuration)` once at module scope. Read the raw
request body first, then parse it as JSON or form data, and route on `${method} ${url.pathname}`.
Routes: GET /health returns { status: "ok" }; POST /send takes { to, subject, message } (400 if one is missing)
and calls emailsApi.emailsTransactionalPost with Recipients.To = [to] and
Content = { From, Subject, Body: [{ ContentType: "HTML", Content }, { ContentType: "PlainText", Content }] }.
The From address must be a sender verified in Elastic Email.
Forward an incoming Idempotency-Key header (req.headers["idempotency-key"]) as the second argument of
emailsTransactionalPost (a new randomUUID() if absent).
Return { success, transactionId, messageId } from data.TransactionID and data.MessageID, or { error } with the
API status on failure (err.response.data.Error).
GET and POST /webhook verify the Elastic Email signature when process.env.ELASTICEMAIL_WEBHOOK_SECRET is set:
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
