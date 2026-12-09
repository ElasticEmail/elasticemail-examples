# Send your first email with Django

Five minutes from a clean clone to a delivered email, sent from a Django view through the Elastic Email
Python SDK. The project is in `django_app/`: settings in `django_project/`, views in `elasticemail_app/`.
It has no database and no models, only JSON views.

## Prerequisites

- Python 3.11+
- Django 4.2+ (installed from `requirements.txt` in step 3)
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
cd elasticemail-examples/python-elasticemail-examples

python -m venv venv && source venv/bin/activate     # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
```

In a project of your own:

```bash
pip install ElasticEmail python-dotenv django
```

## 4. Set your environment variables

Edit `.env` in `python-elasticemail-examples/`, the folder above `django_app/`. `django_project/settings.py`
loads it from there:

```env
ELASTICEMAIL_API_KEY=your_api_key
EMAIL_FROM=Acme <hello@yourdomain.com>
EMAIL_TO=you@yourdomain.com
PUBLIC_URL=http://localhost:8001
```

`settings.py` copies these into Django settings (`settings.ELASTICEMAIL_API_KEY`, `settings.EMAIL_FROM`, ...)
and exits with a message if `ELASTICEMAIL_API_KEY` is missing. `PUBLIC_URL` is used to build double
opt-in confirmation links; `.env.example` sets it to port 3000 for the Flask and FastAPI apps, so change it
to match `runserver`. Full list in [docs/environment-variables.md](../docs/environment-variables.md).

## 5. Send an email

`elasticemail_app/views.py` creates one `ApiClient` and `EmailsApi` when the module is imported and
sends through a small helper:

```python
configuration = ElasticEmail.Configuration()
configuration.api_key["apikey"] = settings.ELASTICEMAIL_API_KEY
api_client = ElasticEmail.ApiClient(configuration)
emails_api = ElasticEmail.EmailsApi(api_client)


def send_html(to, subject, html_body, reply_to=None, attachments=None, idempotency_key=None):
    message = ElasticEmail.EmailTransactionalMessageData(
        Recipients=ElasticEmail.TransactionalRecipient(To=[to]),
        Content=ElasticEmail.EmailContent(
            From=settings.EMAIL_FROM,
            ReplyTo=reply_to,
            Subject=subject,
            Body=[ElasticEmail.BodyPart(ContentType="HTML", Content=html_body)],
            Attachments=attachments,
        ),
    )
    return emails_api.emails_transactional_post(message, idempotency_key=idempotency_key)
```

The `send_email` view parses the JSON body, forwards the caller's `Idempotency-Key` header (or
creates a new one) and returns the ids from the API. It is `csrf_exempt` because it is called by API
clients, not by a form on a page:

```python
@csrf_exempt
@require_POST
def send_email(request):
    body = json_body(request)
    if body is None:
        return JsonResponse({"error": "Invalid request body"}, status=400)

    to = body.get("to")
    subject = body.get("subject")
    message = body.get("message")

    if not all([to, subject, message]):
        return JsonResponse({"error": "Missing required fields: to, subject, message"}, status=400)

    # Forward the client's Idempotency-Key so its retries can't send twice; otherwise use a new one.
    idempotency_key = request.headers.get("Idempotency-Key") or str(uuid.uuid4())

    try:
        result = send_html(to, subject, "<p>{}</p>".format(message), idempotency_key=idempotency_key)
        return JsonResponse({"success": True, "transactionId": result.transaction_id, "messageId": result.message_id})
    except ElasticEmail.ApiException as e:
        return api_error(e)
```

It is routed in `django_project/urls.py`:

```python
urlpatterns = [
    path("health", views.health, name="health"),
    path("send", views.send_email, name="send_email"),
    # ...
]
```

Model constructors take PascalCase keyword arguments (`ContentType=`, `From=`), while responses
expose snake_case attributes (`result.transaction_id`). `api_error()` turns an `ApiException` into
`{ "error": "<message from the API>" }` with the API's own status code.

## 6. Run it

```bash
cd django_app
python manage.py runserver 8001
```

```bash
curl -X POST http://localhost:8001/send \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Django!"}'
```

```json
{ "success": true, "transactionId": "...", "messageId": "..." }
```

The `Idempotency-Key` header is optional. A retry that reuses the same key and body within 24 hours gets
the stored response back instead of sending a second email.

`settings.py` is set up for local use (`DEBUG = True`, `ALLOWED_HOSTS = ["*"]` and a placeholder
`SECRET_KEY`). Change those before you deploy it.

## What else is wired up

| Route | Does |
|---|---|
| `GET /health` | Returns `{ "status": "ok" }` |
| `GET\|POST /webhook` | Event notifications (signed with `ELASTICEMAIL_WEBHOOK_SECRET`, or `?token=` for unsigned webhooks) |
| `POST /inbound?token=` | Inbound mail, forwarded to `CONTACT_EMAIL` with its attachments |
| `POST /double-optin/subscribe` | Stores the contact as Transactional and sends a confirmation link |
| `GET /double-optin/confirm?email=&token=` | Checks the link and adds the contact to `ELASTICEMAIL_LIST_NAME` |
| `GET\|POST /double-optin/webhook` | Confirms on a `Clicked` event for the confirm link (signed, or `?token=`) |

## Next steps

| Do this | Read |
|---|---|
| Understand transactional vs bulk | [Sending email](../docs/sending-email.md) |
| React to opens, clicks and bounces | [Webhooks](../docs/webhooks.md) |
| Receive email, not just send it | [Inbound email](../docs/inbound-email.md) |
| Build a signup that confirms by email | [Double opt-in](../docs/double-opt-in.md) |
| Map API errors to responses | [Error handling](../docs/error-handling.md) |
| The Django project's routes | [django_app/README.md](django_app/README.md) |
| Every script and route | [README.md](README.md) |

## AI assistant prompt

```
Add email sending to my Django project with Elastic Email (REST API v4). Use the PyPI package ElasticEmail,
version 4.x (4.4.0 or newer, which adds the idempotency_key argument), imported as `import ElasticEmail`,
plus python-dotenv.
In settings.py, load .env with python-dotenv and read configuration from environment variables only, never
hardcode keys: ELASTICEMAIL_API_KEY (exit with a clear message if it is missing), EMAIL_FROM (a sender on a
domain verified in Elastic Email), ELASTICEMAIL_WEBHOOK_SECRET and ELASTICEMAIL_WEBHOOK_TOKEN.
In the app's views.py, at import time create `configuration = ElasticEmail.Configuration()`, set
`configuration.api_key["apikey"] = settings.ELASTICEMAIL_API_KEY`, then create one
`ElasticEmail.ApiClient(configuration)` and one `ElasticEmail.EmailsApi(api_client)`.
Function views, routed with path() in urls.py: GET /health (@require_GET) returns JsonResponse({"status": "ok"}).
POST /send (@csrf_exempt, @require_POST) parses request.body as JSON (400 {"error": "Invalid request body"} if it
is not JSON) and answers 400 {"error": "Missing required fields: to, subject, message"} if to, subject or
message is empty.
It builds ElasticEmail.EmailTransactionalMessageData(Recipients=ElasticEmail.TransactionalRecipient(To=[to]),
Content=ElasticEmail.EmailContent(From=settings.EMAIL_FROM, Subject=subject,
Body=[ElasticEmail.BodyPart(ContentType="HTML", Content="<p>" + html.escape(message) + "</p>"), ElasticEmail.BodyPart(ContentType="PlainText", Content=message)])) and calls
emails_api.emails_transactional_post(message, idempotency_key=key).
The key is request.headers["Idempotency-Key"], or str(uuid.uuid4()) when there is none.
Model constructors take PascalCase keyword arguments; the response has snake_case attributes, so return
JsonResponse({"success": True, "transactionId": result.transaction_id, "messageId": result.message_id}).
On ElasticEmail.ApiException return JsonResponse({"error": <the "Error" field of json.loads(e.body), or the raw
body>}, status=e.status or 500).
GET|POST /webhook (@csrf_exempt, @require_http_methods(["GET", "POST"])) receives Elastic Email event
notifications.
When ELASTICEMAIL_WEBHOOK_SECRET is set, read the raw request.body before any parsing and verify the
X-ElasticEmail-Signature header, which holds comma-separated v1=<hex> entries.
Each entry is the lowercase hex HMAC-SHA256, keyed with the secret, of
f"{X-ElasticEmail-Timestamp}\n{METHOD}\n{path+query}\n{raw body}", where path+query is the request target as
received (request.META["RAW_URI"] or ["REQUEST_URI"], else request.get_full_path()) and the body is "" for GET.
Reject a timestamp that is not all digits or is more than 300 seconds from now, compare with hmac.compare_digest,
and answer 401 {"error": "Invalid signature"} on failure.
A verified POST carries the event as a JSON object in the body (400 {"error": "Invalid JSON body"} if it is not
one); a verified GET carries it in request.GET.
Without the secret, compare request.GET["token"] to ELASTICEMAIL_WEBHOOK_TOKEN with hmac.compare_digest
(401 {"error": "Invalid token"} on mismatch) and read the event from request.GET merged with request.POST.
Lowercase the event keys. If there is no status (the test request sent when the webhook is saved), return
{"ok": true}; otherwise log status, to and transaction with CR/LF stripped and return
{"received": true, "status": status}.
```
