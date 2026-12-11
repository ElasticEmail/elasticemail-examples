# Send your first email with Remix

Five minutes from a clean clone to a delivered email, using Remix 2 resource routes and the Elastic
Email TypeScript SDK.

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

Add your domain in the dashboard and publish the SPF and DKIM records it shows you. The `From`
address must be on a verified domain.

Step by step, with the exact DNS records to publish: [How to verify your domain](https://docs.elasticemail.com/docs/verify-domain).

## 3. Install

```bash
git clone https://github.com/ElasticEmail/elasticemail-examples.git
cd elasticemail-examples/remix-elasticemail-examples

cp .env.example typescript/.env   # or javascript/.env
cd typescript                     # or javascript
npm install
```

In a project of your own:

```bash
npm install @elasticemail/elasticemail-client-ts-axios
```

## 4. Set your environment variables

```env
ELASTICEMAIL_API_KEY=your_api_key
EMAIL_FROM=Acme <hello@yourdomain.com>
EMAIL_TO=you@yourdomain.com
PUBLIC_URL=http://localhost:5173
```

Full list in [docs/environment-variables.md](../docs/environment-variables.md).

## 5. Send an email

`app/routes/api.send.ts` - a resource route, so it exports an `action` and no component:

```typescript
// POST /api/send
// Body: { to, subject, message }
import { randomUUID } from "node:crypto";
import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { apiError, emailsApi, from, readJson } from "../lib/elasticemail.server";

export async function action({ request }: ActionFunctionArgs) {
  const { to, subject, message } = await readJson(request);

  if (!to || !subject || !message) {
    return json({ error: "Missing required fields: to, subject, message" }, { status: 400 });
  }

  // Forward the caller's Idempotency-Key so its retries can't send twice; otherwise use a new key.
  const idempotencyKey = request.headers.get("Idempotency-Key") || randomUUID();

  try {
    const { data } = await emailsApi.emailsTransactionalPost({
      Recipients: { To: [to] },
      Content: {
        From: from,
        Subject: subject,
        Body: [
          { ContentType: "HTML", Content: `<p>${message}</p>` },
          { ContentType: "PlainText", Content: message },
        ],
      },
    }, idempotencyKey);
    return json({ success: true, transactionId: data.TransactionID, messageId: data.MessageID });
  } catch (err) {
    const { status, message: error } = apiError(err);
    return json({ error }, { status });
  }
}
```

The `.server.ts` suffix on `app/lib/elasticemail.server.ts` is what guarantees the module - and the
API key with it - never reaches a client bundle.

## 6. Run it

```bash
npm run dev
```

```bash
curl -X POST http://localhost:5173/api/send \
  -H "Content-Type: application/json" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Sent from Remix"}'
```

```json
{ "success": true, "transactionId": "...", "messageId": "..." }
```

## 7. Open the example app

http://localhost:5173 has a page per feature. The pages submit to the same resource routes with
`useFetcher`, so anything the UI does, curl can do too.

Production build: `npm run build && npm start` (port 3000 by default).

## AI assistant prompt

```
Add Elastic Email sending to a Remix 2 (Vite) app in TypeScript with resource routes.
Use the npm package @elasticemail/elasticemail-client-ts-axios (^4.5.1). Read the API key from
process.env.ELASTICEMAIL_API_KEY and the sender from process.env.EMAIL_FROM; never hardcode keys.
In app/lib/elasticemail.server.ts create `new Configuration({ apiKey })` and `new EmailsApi(configuration)` lazily,
so the client never reaches the browser bundle.
app/routes/api.send.ts exports `action({ request }: ActionFunctionArgs)` that takes { to, subject, message } (400
if one is missing) and calls emailsApi.emailsTransactionalPost with Recipients.To = [to] and
Content = { From, Subject, Body: [{ ContentType: "HTML", Content }, { ContentType: "PlainText", Content }] }.
The From address must be a sender verified in Elastic Email.
Forward an incoming Idempotency-Key header as the second argument of emailsTransactionalPost (a new randomUUID() if absent).
Return json({ success, transactionId, messageId }) (from @remix-run/node) from data.TransactionID and
data.MessageID, or json({ error }, { status }) with the API status on failure (err.response.data.Error).
app/routes/api.webhook.ts exports loader (GET) and action (POST) and verifies the Elastic Email signature when
process.env.ELASTICEMAIL_WEBHOOK_SECRET is set, reading the raw body with request.text():
X-ElasticEmail-Signature holds comma-separated v1=<hex> entries, each the hex HMAC-SHA256 (node:crypto, key = the
secret) of `${X-ElasticEmail-Timestamp}\n${METHOD}\n${url.pathname + url.search}\n${raw body}`, with the raw body read before
parsing; reject timestamps more than 300 s off, compare with crypto.timingSafeEqual, answer 401 on failure, then
read the event from the JSON body (POST) or the query (GET). Without the secret it checks ?token= against
ELASTICEMAIL_WEBHOOK_TOKEN with a constant-time compare and answers 401 on mismatch. Log the status field.
```

## Next steps

| Do this | Read |
|---|---|
| Understand transactional vs bulk | [Sending email](../docs/sending-email.md) |
| Attach files or embed images | [Attachments](../docs/attachments.md) |
| React to opens, clicks and bounces | [Webhooks](../docs/webhooks.md) |
| Build a signup that confirms by email | [Double opt-in](../docs/double-opt-in.md) |
| Every route and file | [README.md](README.md) |
