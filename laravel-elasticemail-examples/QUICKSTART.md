# Send your first email with Laravel

Five minutes from a clean Laravel 13 project to a delivered email, calling the Elastic Email PHP SDK
through a small service class.

## Why not Laravel's Mail facade?

You can point Laravel's SMTP transport at Elastic Email and use `Mail::send()`. These examples take
the API route instead, because the API hands back a `TransactionID` and a `MessageID` for every send.
Those ids are what you need to check delivery, correlate webhook events and support a customer asking
where their receipt went. Blade still renders the HTML - it is passed as the body rather than handed
to a mailer.

## Prerequisites

- PHP 8.3+ (8.3.36, 8.4.27, 8.5.12 or newer; earlier releases are open to CVE-2026-109618 and CVE-2026-109619) and Composer
- A Laravel 13 project (`composer create-project laravel/laravel`)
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

These files drop into a fresh Laravel 13 project. Copy `app/`, `config/`, `routes/api.php` and
`resources/views/emails/` over the skeleton, then:

```bash
composer require elasticemail/elasticemail-php:^4.4

cp .env.example .env
php artisan key:generate
php artisan install:api     # Laravel 13 ships without routes/api.php
```

## 4. Set your environment variables

```env
ELASTICEMAIL_API_KEY=your_api_key
EMAIL_FROM=Acme <hello@yourdomain.com>
CONTACT_EMAIL=team@yourdomain.com
PUBLIC_URL=http://localhost:8000
```

`config/elasticemail.php` reads these, so the rest of the app never touches `env()` directly. Full
list in [docs/environment-variables.md](../docs/environment-variables.md).

## 5. Send an email

`App\Services\ElasticEmail` is registered as a singleton and autowired into controllers:

```php
use App\Services\ElasticEmail;

class EmailController extends Controller
{
    public function __construct(private ElasticEmail $ee) {}

    public function sendWelcome(Request $request)
    {
        $request->validate([
            'email' => 'required|email',
            'name' => 'required|string',
        ]);

        try {
            $html = view('emails.welcome', [
                'name' => $request->name,
                'actionUrl' => config('elasticemail.public_url'),
            ])->render();

            return $this->sent($this->ee->sendHtml($request->email, "Welcome, {$request->name}!", $html));
        } catch (\Exception $e) {
            return $this->fail($e);
        }
    }
}
```

`sent()` and `fail()` are two helpers on the base controller: one returns
`{ success, transactionId, messageId }`, the other turns an `ApiException` into
`{ error }` with the API's own status code.

`sendHtml()` covers the common case. Extra `EmailContent` keys (snake_case: `attachments`, `headers`,
`reply_to`) go in the third argument; `Options` such as `time_offset` in the fourth.

## 6. Run it

```bash
php artisan serve
```

```bash
curl -X POST http://localhost:8000/api/send \
  -H "Content-Type: application/json" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Laravel!"}'
```

```json
{ "success": true, "transactionId": "...", "messageId": "..." }
```

Or from the console:

```bash
php artisan email:send-test you@yourdomain.com --name="Ann"
```

## What else is wired up

| Route | Does |
|---|---|
| `POST /api/send/welcome` | Blade view rendered and sent |
| `POST /api/send/attachment` | Uploaded file attached (multipart) |
| `POST /api/send/cid` | Inline image referenced as `cid:logo.png` |
| `POST /api/send/template` | Hosted template, created on first use |
| `POST /api/send/batch` | Bulk send with per-recipient merge fields |
| `POST /api/contact` | Contact form: confirmation to the visitor, notification to the team |
| `GET|POST /api/webhook` | Event notifications (signed with `ELASTICEMAIL_WEBHOOK_SECRET`, or `?token=` for unsigned webhooks) |
| `POST /api/inbound?token=` | Inbound mail, forwarded to `CONTACT_EMAIL` |
| `/api/contacts`, `/api/domains`, `/api/double-optin/*` | Full CRUD, see the README |

## AI assistant prompt

```
Add Elastic Email sending to a Laravel 13 app (PHP 8.3+).
Use the Composer package elasticemail/elasticemail-php (^4.5). config/elasticemail.php reads ELASTICEMAIL_API_KEY
and EMAIL_FROM with env(); the rest of the app uses config('elasticemail.*'); never hardcode keys.
App\Services\ElasticEmail (a singleton) builds Configuration::getDefaultConfiguration()->setApiKey('X-ElasticEmail-ApiKey', $key)
and new EmailsApi(new GuzzleHttp\Client(), $config) (namespace ElasticEmail\Api, ElasticEmail\Model).
routes/api.php: Route::get('/health') returns ['status' => 'ok']; Route::post('/send') validates
{ to, subject, message } and calls $emailsApi->emailsTransactionalPost(new EmailTransactionalMessageData([
'recipients' => new TransactionalRecipient(['to' => [$to]]), 'content' => new EmailContent(['from' => ...,
'subject' => ..., 'body' => [new BodyPart(['content_type' => 'HTML', ...]), new BodyPart(['content_type' => 'PlainText', ...])]])]), $key).
The From address must be a sender verified in Elastic Email.
Forward an incoming Idempotency-Key header as the second argument (bin2hex(random_bytes(16)) if absent).
Return response()->json(['success' => true, 'transactionId' => $result->getTransactionId(), 'messageId' =>
$result->getMessageId()]), or on ApiException ['error' => ...] with the API status (Error from getResponseBody()).
Route::match(['GET', 'POST'], '/webhook') verifies the Elastic Email signature when ELASTICEMAIL_WEBHOOK_SECRET is
set: X-ElasticEmail-Signature holds comma-separated v1=<hex> entries, each hash_hmac('sha256', ..., $secret) of
"{X-ElasticEmail-Timestamp}\n{METHOD}\n{$request->getRequestUri()}\n{$request->getContent()}"; reject timestamps
more than 300 s off, compare with hash_equals, answer 401 on failure. Without the secret it checks ?token=
against ELASTICEMAIL_WEBHOOK_TOKEN with hash_equals.
```

## Next steps

| Do this | Read |
|---|---|
| Understand transactional vs bulk | [Sending email](../docs/sending-email.md) |
| Attach files or embed images | [Attachments](../docs/attachments.md) |
| React to opens, clicks and bounces | [Webhooks](../docs/webhooks.md) |
| Build a signup that confirms by email | [Double opt-in](../docs/double-opt-in.md) |
| Every route, request shape and response | [README.md](README.md) |
