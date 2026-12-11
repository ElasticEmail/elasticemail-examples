# Send your first email with RedwoodJS

Five minutes from a clean clone to a delivered email, using RedwoodJS 8 serverless functions and the
Elastic Email TypeScript SDK.

## Prerequisites

- Node.js 20+ and Yarn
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
cd elasticemail-examples/redwoodjs-elasticemail-examples

cp .env.example typescript/.env   # or javascript/.env
cd typescript                     # or javascript
yarn install
```

In a project of your own:

```bash
yarn workspace api add @elasticemail/elasticemail-client-ts-axios
```

The dependency belongs to the `api` side. Adding it to `web` would put an API client - and the
temptation to use a key there - into the browser bundle.

## 4. Set your environment variables

```env
ELASTICEMAIL_API_KEY=your_api_key
EMAIL_FROM=Acme <hello@yourdomain.com>
EMAIL_TO=you@yourdomain.com
PUBLIC_URL=http://localhost:8910
```

Redwood loads `.env` from the project root for both sides. Full list in
[docs/environment-variables.md](../docs/environment-variables.md).

## 5. Send an email

`api/src/functions/send.ts` - functions receive an API Gateway style `event`, so the JSON body comes
off `event.body` as a string:

```typescript
import type { APIGatewayEvent } from "aws-lambda";
import { emailsApi, from, apiError } from "src/lib/elasticemail";

export const handler = async (event: APIGatewayEvent) => {
  const { to, subject, message } = JSON.parse(event.body ?? "{}");

  try {
    const { data } = await emailsApi.emailsTransactionalPost({
      Recipients: { To: [to] },
      Content: {
        From: from,
        Subject: subject,
        Body: [{ ContentType: "HTML", Content: `<p>${message}</p>` }],
      },
    });
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ success: true, transactionId: data.TransactionID, messageId: data.MessageID }),
    };
  } catch (err) {
    const { status, message: error } = apiError(err);
    return { statusCode: status, body: JSON.stringify({ error }) };
  }
};
```

Signed webhooks (created with `EnableSigning` and `DeliveryMethod: PostJson`) arrive as JSON with an
`X-ElasticEmail-Signature` header that `readWebhook` in `api/src/lib/elasticemail.ts` verifies against
`ELASTICEMAIL_WEBHOOK_SECRET`. Inbound notifications and unsigned webhooks arrive form-encoded or in the
query string and are parsed with `URLSearchParams`.

## 6. Run it

```bash
yarn rw dev
```

The web side proxies `/.redwood/functions/*` to the API server on port 8911, so one URL works from
the browser and from curl:

```bash
curl -X POST http://localhost:8910/.redwood/functions/send \
  -H "Content-Type: application/json" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Sent from RedwoodJS"}'
```

```json
{ "success": true, "transactionId": "...", "messageId": "..." }
```

## 7. Open the example app

http://localhost:8910 has a page per feature, each posting to one of the functions.

When you register a webhook or inbound route, the URL is `PUBLIC_URL/.redwood/functions/webhook`
(signed webhooks) or `PUBLIC_URL/.redwood/functions/inbound?token=...` - note the `.redwood/functions` prefix.

## AI assistant prompt

```
Add Elastic Email sending to a RedwoodJS 8 app as TypeScript serverless functions on the api side, with the npm
package @elasticemail/elasticemail-client-ts-axios (^4.5.1) in api/package.json. api/src/lib/elasticemail.ts reads
process.env.ELASTICEMAIL_API_KEY and process.env.EMAIL_FROM (never hardcode keys) and creates
`new Configuration({ apiKey })` and `new EmailsApi(configuration)` lazily.
api/src/functions/send.ts exports `handler(event: APIGatewayEvent, context)` (served at /.redwood/functions/send,
405 for anything but POST) that parses { to, subject, message } from event.body (400 if one is missing) and calls
emailsApi.emailsTransactionalPost with Recipients.To = [to] and
Content = { From, Subject, Body: [{ ContentType: "HTML", Content }, { ContentType: "PlainText", Content }] }.
The From address must be a sender verified in Elastic Email.
Forward an incoming Idempotency-Key header as the second argument of emailsTransactionalPost (a new randomUUID() if absent).
Return { statusCode, headers, body } with body JSON { success, transactionId, messageId } from data.TransactionID
and data.MessageID, or { error } with the API status on failure (err.response.data.Error).
api/src/functions/webhook.ts accepts GET and POST and verifies the Elastic Email signature when
process.env.ELASTICEMAIL_WEBHOOK_SECRET is set. The public path is "/.redwood/functions" + event.path, the query
is re-encoded from queryStringParameters, and event.body is base64-decoded when isBase64Encoded.
X-ElasticEmail-Signature holds comma-separated v1=<hex> entries, each the hex HMAC-SHA256 (node:crypto, key = the
secret) of `${X-ElasticEmail-Timestamp}\n${METHOD}\n${public path + query}\n${raw body}`, with the raw body read before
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
| Every function and page | [README.md](README.md) |
