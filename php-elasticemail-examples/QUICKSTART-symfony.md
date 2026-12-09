# Send your first email with Symfony

Five minutes from a clean clone to a delivered email, from a minimal Symfony app (MicroKernel, PHP
routing config, Symfony 6.4 or 7) that calls the Elastic Email PHP SDK through a small service class.
No Symfony Mailer.

## Prerequisites

- PHP 8.2+ (8.2.35, 8.3.36, 8.4.27, 8.5.12 or newer; earlier releases are open to CVE-2026-109618 and CVE-2026-109619) and Composer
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
cd elasticemail-examples/php-elasticemail-examples

cp .env.example .env
cd symfony_app
composer install
```

`public/index.php` loads `.env` from the parent folder (`php-elasticemail-examples/.env`), so one
`.env` serves both the standalone examples and this app.

In a Symfony project of your own:

```bash
composer require elasticemail/elasticemail-php:^4.5
```

## 4. Set your environment variables

Edit `.env`:

```env
ELASTICEMAIL_API_KEY=your_api_key
EMAIL_FROM=Acme <hello@yourdomain.com>
CONTACT_EMAIL=team@yourdomain.com
ELASTICEMAIL_WEBHOOK_TOKEN=change_me
ELASTICEMAIL_WEBHOOK_SECRET=
PUBLIC_URL=http://localhost:8081
```

`.env.example` sets `PUBLIC_URL` to port 3000. The Symfony app runs on 8081, and double opt-in
confirm links are built from `PUBLIC_URL`, so change it as shown. Full list in
[docs/environment-variables.md](../docs/environment-variables.md).

## 5. Send an email

`App\Service\ElasticEmail` (`src/Service/ElasticEmail.php`) is autowired into the controllers. It
builds the SDK configuration once and hands out API clients:

```php
public function __construct()
{
    $apiKey = $this->env('ELASTICEMAIL_API_KEY');
    if (!$apiKey) {
        throw new \RuntimeException('ELASTICEMAIL_API_KEY is not set. Copy ../.env.example to ../.env and add your key.');
    }
    $this->config = Configuration::getDefaultConfiguration()->setApiKey('X-ElasticEmail-ApiKey', $apiKey);
}

public function emails(): EmailsApi
{
    return new EmailsApi(new Client(), $this->config);
}
```

`config/routes.php` maps `POST /send` to `EmailController::send` (`src/Controller/EmailController.php`):

```php
public function send(Request $request): JsonResponse
{
    $body = $this->body($request);
    $to = $body['to'] ?? null;
    $subject = $body['subject'] ?? null;
    $message = $body['message'] ?? null;

    if (!$to || !$subject || !$message) {
        return new JsonResponse(['error' => 'Missing required fields: to, subject, message'], 400);
    }

    // Forward the client's Idempotency-Key so its retries can't send twice; otherwise use a new one.
    $idempotencyKey = $request->headers->get('Idempotency-Key') ?: bin2hex(random_bytes(16));

    try {
        return $this->transactional($to, new EmailContent([
            'from' => $this->ee->from(),
            'subject' => $subject,
            'body' => [new BodyPart(['content_type' => 'HTML', 'content' => "<p>{$message}</p>"])],
        ]), null, $idempotencyKey);
    } catch (\Exception $e) {
        return $this->fail($e);
    }
}
```

`transactional()` wraps the content in `EmailTransactionalMessageData` and calls
`emailsTransactionalPost($data, $idempotencyKey)`, then answers `{ success, transactionId, messageId }`.
`fail()` uses `errorDetails()` from the service to turn an `ApiException` into
`{ "error": "<message from the API>" }` with the API's own status code.

## 6. Run it

From `symfony_app/`:

```bash
php -S localhost:8081 -t public
```

```bash
curl -X POST http://localhost:8081/send \
  -H "Content-Type: application/json" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Symfony!"}'
```

```json
{ "success": true, "transactionId": "...", "messageId": "..." }
```

To retry a request safely, send it again with the same `Idempotency-Key` header
(`-H "Idempotency-Key: <your key>"`). The controller forwards it to Elastic Email, which returns the
first response instead of sending twice. See
[Retrying safely](../docs/sending-email.md#retrying-safely-idempotency-key).

## What else is wired up

| Route | Does |
|---|---|
| `GET /health` | Answers `{ "status": "ok" }` |
| `POST /send-prevent-threading` | Same subject, unique `X-Entity-Ref-ID` header so Gmail does not thread |
| `POST /send-batch` | Bulk send with per-recipient merge fields (`{firstname}`) |
| `POST /send-attachment` | Text file attachment |
| `POST /send-cid` | Inline image referenced as `cid:logo.png` |
| `POST /send-scheduled` | `{ to, subject, message, timeOffset }`, delivered `timeOffset` minutes from now |
| `POST /send-template` | Hosted template, created on first use |
| `GET\|POST /domains` | List domains, add a domain |
| `GET\|POST /contacts` | List contacts on a list, add a contact |
| `GET\|POST /webhook` | Event notifications (signed with `ELASTICEMAIL_WEBHOOK_SECRET`, or `?token=` for unsigned webhooks) |
| `POST /inbound?token=` | Inbound mail, forwarded to `CONTACT_EMAIL` |
| `POST /double-optin/subscribe` | Stores the contact as Transactional and sends a confirmation link |
| `GET /double-optin/confirm?email=&token=` | Checks the HMAC token and adds the contact to `ELASTICEMAIL_LIST_NAME` |
| `GET\|POST /double-optin/webhook` | Confirms on a `Clicked` event for the confirm link (signed, or `?token=`) |

Both webhook routes share one check in `WebhookController`: with `ELASTICEMAIL_WEBHOOK_SECRET` set,
a request without a valid `X-ElasticEmail-Signature`, or older than 5 minutes, gets 401. Create the
webhook with `php src/webhooks/manage.php` (from `php-elasticemail-examples/`) and store the
`SigningSecret` it prints. Request shapes for every route are in
[symfony_app/README.md](symfony_app/README.md).

## Next steps

| Do this | Read |
|---|---|
| Understand transactional vs bulk | [Sending email](../docs/sending-email.md) |
| Attach files or embed images | [Attachments](../docs/attachments.md) |
| React to opens, clicks and bounces | [Webhooks](../docs/webhooks.md) |
| Receive email, not just send it | [Inbound email](../docs/inbound-email.md) |
| Build a signup that confirms by email | [Double opt-in](../docs/double-opt-in.md) |
| Every route of the Symfony app | [symfony_app/README.md](symfony_app/README.md) |
| Every script and route | [README.md](README.md) |

## AI assistant prompt

```
Add email sending with Elastic Email to a Symfony 6.4 or 7 app (PHP 8.2+), without Symfony Mailer.
Use the Composer package elasticemail/elasticemail-php (^4.5), which uses Guzzle. Read the API key from the
ELASTICEMAIL_API_KEY environment variable and the verified sender from EMAIL_FROM; never hardcode keys or addresses.
Create an autowired service App\Service\ElasticEmail whose constructor throws a RuntimeException when the API key is
empty and otherwise builds Configuration::getDefaultConfiguration()->setApiKey('X-ElasticEmail-ApiKey', $apiKey).
It returns new EmailsApi(new GuzzleHttp\Client(), $config) from an emails() method.
Route POST /send to EmailController::send. Read the body with json_decode($request->getContent(), true), falling back
to $request->request->all(). Take { to, subject, message } and answer 400 with
{ "error": "Missing required fields: to, subject, message" } when one is missing.
Call emailsTransactionalPost(new EmailTransactionalMessageData(['recipients' => new TransactionalRecipient(['to' => [$to]]),
'content' => new EmailContent(['from' => ..., 'subject' => $subject, 'body' => [new BodyPart(['content_type' => 'HTML',
'content' => '<p>' . htmlspecialchars($message) . '</p>']), new BodyPart(['content_type' => 'PlainText', 'content' => $message])]])]), $idempotencyKey). Model constructors take snake_case keys.
The idempotency key is the incoming Idempotency-Key header when present, otherwise bin2hex(random_bytes(16)).
Answer a JsonResponse { success: true, transactionId: getTransactionId(), messageId: getMessageId() }.
On ElasticEmail\ApiException answer { error } with getCode() as the status (500 if below 400), where error is the
"Error" field decoded from getResponseBody(); any other exception is a 500 with its message.
Add GET /health returning { status: "ok" }.
Route GET and POST /webhook to a controller that verifies Elastic Email webhooks. When ELASTICEMAIL_WEBHOOK_SECRET is
set: X-ElasticEmail-Signature holds comma-separated v1=<hex> entries, each the lowercase hex
hash_hmac('sha256', $timestamp . "\n" . strtoupper($method) . "\n" . $target . "\n" . $body, $secret), where $timestamp
is the X-ElasticEmail-Timestamp header, $target is $request->getRequestUri() (path + query exactly as received) and
$body is $request->getContent(). Require ctype_digit($timestamp) and a timestamp no more than 300 s from now, compare
each entry with hash_equals, and answer 401 { error: "Invalid signature" } when none match. Then read the event from
the JSON body (POST, 400 { error: "Invalid JSON body" } if it does not decode to an array) or the query string (GET),
with lowercased keys.
When the secret is not set, compare the token query parameter with ELASTICEMAIL_WEBHOOK_TOKEN using hash_equals,
answer 401 { error: "Invalid token" } on mismatch, and read the event from the query and form fields.
Answer { ok: true } when status is empty (Elastic Email's test request), otherwise log status, to and transaction with
error_log and answer { received: true, status }.
```
