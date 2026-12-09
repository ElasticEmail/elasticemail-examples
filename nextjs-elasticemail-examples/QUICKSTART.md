# Send your first email with Next.js

Five minutes from a clean clone to a delivered email, using Next.js 15 (App Router) and the Elastic
Email TypeScript SDK.

## Prerequisites

- Node.js 18.18+ (20 or 22 recommended)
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

In the dashboard, add your domain and publish the SPF and DKIM records it shows you. Every email you
send has to come from an address on a verified domain - there is no shared sandbox sender.

Step by step, with the exact DNS records to publish: [How to verify your domain](https://docs.elasticemail.com/docs/verify-domain).

## 3. Install

```bash
git clone https://github.com/ElasticEmail/elasticemail-examples.git
cd elasticemail-examples/nextjs-elasticemail-examples/typescript   # or javascript

npm install
cp .env.example .env
```

In a project of your own:

```bash
npm install @elasticemail/elasticemail-client-ts-axios
```

## 4. Set your environment variables

Edit `.env`:

```env
ELASTICEMAIL_API_KEY=your_api_key
EMAIL_FROM=Acme <hello@yourdomain.com>
EMAIL_TO=you@yourdomain.com
```

`EMAIL_FROM` must be on the domain you verified in step 2. The remaining variables are documented in
[docs/environment-variables.md](../docs/environment-variables.md).

## 5. Send an email

`src/app/api/send/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { Configuration, EmailsApi } from "@elasticemail/elasticemail-client-ts-axios";

const emailsApi = new EmailsApi(new Configuration({ apiKey: process.env.ELASTICEMAIL_API_KEY }));

export async function POST(request: Request) {
  const { to, subject, message } = await request.json();

  try {
    const { data } = await emailsApi.emailsTransactionalPost({
      Recipients: { To: [to] },
      Content: {
        From: process.env.EMAIL_FROM!,
        Subject: subject,
        Body: [
          { ContentType: "HTML", Content: `<p>${message}</p>` },
          { ContentType: "PlainText", Content: message },
        ],
      },
    });

    return NextResponse.json({
      success: true,
      transactionId: data.TransactionID,
      messageId: data.MessageID,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.response?.data?.Error ?? err.message },
      { status: err.response?.status ?? 500 },
    );
  }
}
```

Keep this on the server. An API route, a Server Action or a Route Handler all work; a Client
Component does not, because the key would ship to the browser.

## 6. Run it

```bash
npm run dev
```

```bash
curl -X POST http://localhost:3000/api/send \
  -H "Content-Type: application/json" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Sent from Next.js"}'
```

```json
{ "success": true, "transactionId": "...", "messageId": "..." }
```

Check the inbox. If nothing arrives, the response body carries the reason - see
[docs/troubleshooting.md](../docs/troubleshooting.md).

## 7. Open the example app

http://localhost:3000 has a page per feature, each with a form and a result box: attachments, inline
images, templates, scheduling, contacts, domains, statistics, double opt-in, webhooks and inbound.

## AI assistant prompt

```
Add Elastic Email sending to a Next.js 15 App Router project in TypeScript.
Use the npm package @elasticemail/elasticemail-client-ts-axios (^4.5.0). Read the API key from
process.env.ELASTICEMAIL_API_KEY and the sender from process.env.EMAIL_FROM; never hardcode keys or import the
client into a Client Component. In src/lib/elasticemail.ts create `new Configuration({ apiKey })` and
`new EmailsApi(configuration)` lazily, so `next build` does not throw without a .env.
src/app/api/send/route.ts exports `async function POST(request: Request)` that takes { to, subject, message }
(400 if one is missing) and calls emailsApi.emailsTransactionalPost with Recipients.To = [to] and
Content = { From, Subject, Body: [{ ContentType: "HTML", Content }, { ContentType: "PlainText", Content }] }.
The From address must be a sender verified in Elastic Email.
Forward an incoming Idempotency-Key header as the second argument of emailsTransactionalPost (a new randomUUID() if absent).
Return NextResponse.json({ success, transactionId, messageId }) from data.TransactionID and data.MessageID, or
{ error } with the API status on failure (err.response.data.Error).
src/app/api/webhook/route.ts exports GET and POST and verifies the Elastic Email signature when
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
| Send to many people at once with per-person values | [Sending email](../docs/sending-email.md) |
| Attach a file or embed an image | [Attachments](../docs/attachments.md) |
| Move the copy into a hosted template | [Templates](../docs/templates.md) |
| React to opens, clicks and bounces | [Webhooks](../docs/webhooks.md) |
| Build a signup that confirms by email | [Double opt-in](../docs/double-opt-in.md) |
| Every route and file in this example | [README.md](typescript/README.md) |
