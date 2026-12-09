# Send your first email with PHP

Five minutes from a clean clone to a delivered email, using the Elastic Email PHP SDK. Works plain,
with Slim, or with Symfony.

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

composer install
cp .env.example .env
```

In a project of your own:

```bash
composer require elasticemail/elasticemail-php vlucas/phpdotenv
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

```php
<?php
require 'vendor/autoload.php';

use ElasticEmail\Api\EmailsApi;
use ElasticEmail\Configuration;
use ElasticEmail\Model\BodyPart;
use ElasticEmail\Model\EmailContent;
use ElasticEmail\Model\EmailTransactionalMessageData;
use ElasticEmail\Model\TransactionalRecipient;

$config = Configuration::getDefaultConfiguration()
    ->setApiKey('X-ElasticEmail-ApiKey', getenv('ELASTICEMAIL_API_KEY'));

$emailsApi = new EmailsApi(new GuzzleHttp\Client(), $config);

$result = $emailsApi->emailsTransactionalPost(new EmailTransactionalMessageData([
    'recipients' => new TransactionalRecipient(['to' => ['you@yourdomain.com']]),
    'content' => new EmailContent([
        'from' => 'Acme <hello@yourdomain.com>',
        'subject' => 'Hello from Elastic Email!',
        'body' => [
            new BodyPart(['content_type' => 'HTML', 'content' => '<h1>Welcome!</h1>']),
            new BodyPart(['content_type' => 'PlainText', 'content' => 'Welcome!']),
        ],
    ]),
]));

echo 'Transaction ID: ' . $result->getTransactionId() . "\n";
```

Model constructors take **snake_case** keys - `content_type`, `binary_content`, `template_name`,
`time_offset` - while the wire format is PascalCase. The SDK translates.

Run the version in this repository:

```bash
php src/send/basic.php
```

`src/bootstrap.php` loads `.env`, builds the `Configuration` once and exposes `ee_config()`,
`ee_from()`, `ee_to()` and the error helpers every script uses.

## 6. Or run a web app

Slim:

```bash
php -S localhost:8080 src/slim_app.php

curl -X POST http://localhost:8080/send \
  -H "Content-Type: application/json" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from PHP!"}'
```

Symfony:

```bash
cd symfony_app
composer install
php -S localhost:8081 -t public
```

Both expose the same routes and the same JSON shapes.

## Handling failures

```php
try {
    $result = $emailsApi->emailsTransactionalPost($data);
} catch (ElasticEmail\ApiException $e) {
    $status = $e->getCode();
    $body = $e->getResponseBody();   // {"Error": "..."}
}
```

`ee_error_details()` in `src/bootstrap.php` turns that into `['status' => int, 'message' => string]`,
which is what the web apps return. See [Error handling](../docs/error-handling.md).

## AI assistant prompt

```
Write a Slim 4 app in PHP 8.2+ (src/slim_app.php, served with php -S) that sends email with Elastic Email.
Use the Composer packages elasticemail/elasticemail-php (^4.5) and vlucas/phpdotenv (^5.6). Read ELASTICEMAIL_API_KEY
and EMAIL_FROM from $_ENV / getenv(); never hardcode keys or addresses.
Build Configuration::getDefaultConfiguration()->setApiKey('X-ElasticEmail-ApiKey', $key) and
new EmailsApi(new GuzzleHttp\Client(), $config) (namespaces ElasticEmail\Api, ElasticEmail\Model).
$app->get('/health') returns {"status":"ok"}; $app->post('/send') takes { to, subject, message } (400 if one is
missing) and calls $emailsApi->emailsTransactionalPost(new EmailTransactionalMessageData([
'recipients' => new TransactionalRecipient(['to' => [$to]]), 'content' => new EmailContent(['from' => ...,
'subject' => ..., 'body' => [new BodyPart(['content_type' => 'HTML', ...]), new BodyPart(['content_type' => 'PlainText', ...])]])]), $key).
Model constructors take snake_case keys.
The From address must be a sender verified in Elastic Email.
Forward an incoming Idempotency-Key header as the second argument (bin2hex(random_bytes(16)) if absent).
Return {"success": true, "transactionId": $result->getTransactionId(), "messageId": $result->getMessageId()}, or
on ElasticEmail\ApiException {"error": ...} with status $e->getCode() (Error decoded from getResponseBody()).
$app->map(['GET', 'POST'], '/webhook') verifies the Elastic Email signature when ELASTICEMAIL_WEBHOOK_SECRET is
set: X-ElasticEmail-Signature holds comma-separated v1=<hex> entries, each hash_hmac('sha256', ..., $secret) of
"{X-ElasticEmail-Timestamp}\n{METHOD}\n{REQUEST_URI}\n{(string) $request->getBody()}"; reject timestamps more than
300 s off, compare with hash_equals, answer 401 on failure. Without the secret it checks ?token= against
ELASTICEMAIL_WEBHOOK_TOKEN with hash_equals.
```

## Next steps

```bash
php src/send/batch.php             # one call, personalized per recipient
php src/attachments/send.php       # base64 file attachment
php src/attachments/send_cid.php   # inline image via cid:
php src/templates/send.php         # hosted template + merge values
php src/webhooks/manage.php        # create a signed webhook, rotate its secret, delete it
```

| Do this | Read |
|---|---|
| Understand transactional vs bulk | [Sending email](../docs/sending-email.md) |
| Attach files or embed images | [Attachments](../docs/attachments.md) |
| React to opens, clicks and bounces | [Webhooks](../docs/webhooks.md) |
| Receive email, not just send it | [Inbound email](../docs/inbound-email.md) |
| Every script and route | [README.md](README.md) |
