# Send your first email with FastAPI

Five minutes from a clean clone to a delivered email, sent from a FastAPI endpoint served by Uvicorn,
through the Elastic Email Python SDK. The app is a single file, `examples/fastapi_app.py`.

## Prerequisites

- Python 3.11+
- FastAPI 0.109+ and Uvicorn 0.27+ (installed from `requirements.txt` in step 3)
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
pip install ElasticEmail python-dotenv fastapi uvicorn
```

## 4. Set your environment variables

Edit `.env`:

```env
ELASTICEMAIL_API_KEY=your_api_key
EMAIL_FROM=Acme <hello@yourdomain.com>
EMAIL_TO=you@yourdomain.com
```

`examples/ee.py` loads `.env` and builds the SDK configuration; the app exits with a message if
`ELASTICEMAIL_API_KEY` is missing. `PORT` (default `3000`) sets the port. Full list in
[docs/environment-variables.md](../docs/environment-variables.md).

## 5. Send an email

The app creates one `ApiClient` and `EmailsApi` at import time and sends through a small helper:

```python
configuration = get_configuration()
api_client = ElasticEmail.ApiClient(configuration)
emails_api = ElasticEmail.EmailsApi(api_client)


def send_html(to, subject, html_body, reply_to=None, attachments=None, idempotency_key=None):
    message = ElasticEmail.EmailTransactionalMessageData(
        Recipients=ElasticEmail.TransactionalRecipient(To=[to]),
        Content=ElasticEmail.EmailContent(
            From=FROM,
            ReplyTo=reply_to,
            Subject=subject,
            Body=[ElasticEmail.BodyPart(ContentType="HTML", Content=html_body)],
            Attachments=attachments,
        ),
    )
    return emails_api.emails_transactional_post(message, idempotency_key=idempotency_key)
```

The request body is a Pydantic model, and the `Idempotency-Key` header arrives as a `Header`
parameter. The endpoint forwards it (or creates a new one) and returns the ids from the API:

```python
class EmailRequest(BaseModel):
    to: str
    subject: str
    message: str


@app.post("/send")
async def send_email(email_request: EmailRequest, idempotency_key: Optional[str] = Header(None)):
    # Forward the client's Idempotency-Key so its retries can't send twice; otherwise use a new one.
    idempotency_key = idempotency_key or str(uuid.uuid4())

    try:
        result = send_html(
            email_request.to,
            email_request.subject,
            "<p>{}</p>".format(email_request.message),
            idempotency_key=idempotency_key,
        )
        return {"success": True, "transactionId": result.transaction_id, "messageId": result.message_id}
    except ElasticEmail.ApiException as e:
        return api_error(e)
```

Model constructors take PascalCase keyword arguments (`ContentType=`, `From=`), while responses
expose snake_case attributes (`result.transaction_id`). `api_error()` turns an `ApiException` into
`{ "error": "<message from the API>" }` with the API's own status code.

A `RequestValidationError` handler replaces FastAPI's default 422 response with the same shape the
other stacks use: `400 { "error": "Missing required fields: ..." }`, listing the fields that are
missing, or `400 { "error": "Invalid request body" }` for any other validation failure.

## 6. Run it

```bash
python examples/fastapi_app.py
```

Or with auto-reload, from the same folder:

```bash
uvicorn examples.fastapi_app:app --reload --port 3000
```

```bash
curl -X POST http://localhost:3000/send \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from FastAPI!"}'
```

```json
{ "success": true, "transactionId": "...", "messageId": "..." }
```

The `Idempotency-Key` header is optional. A retry that reuses the same key and body within 24 hours gets
the stored response back instead of sending a second email. FastAPI also serves interactive API docs at
http://localhost:3000/docs, where you can try `/send` from the browser.

## What else is wired up

| Route | Does |
|---|---|
| `GET /health` | Returns `{ "status": "ok" }` |
| `GET\|POST /webhook` | Event notifications (signed with `ELASTICEMAIL_WEBHOOK_SECRET`, or `?token=` for unsigned webhooks) |
| `POST /inbound?token=` | Inbound mail, forwarded to `CONTACT_EMAIL` with its attachments |
| `POST /double-optin/subscribe` | Stores the contact as Transactional and sends a confirmation link |
| `GET /double-optin/confirm?email=&token=` | Checks the link and adds the contact to `ELASTICEMAIL_LIST_NAME` |
| `GET\|POST /double-optin/webhook` | Confirms on a `Clicked` event for the confirm link (signed, or `?token=`) |
| `GET /docs` | OpenAPI docs generated by FastAPI |

## Next steps

| Do this | Read |
|---|---|
| Understand transactional vs bulk | [Sending email](../docs/sending-email.md) |
| React to opens, clicks and bounces | [Webhooks](../docs/webhooks.md) |
| Receive email, not just send it | [Inbound email](../docs/inbound-email.md) |
| Build a signup that confirms by email | [Double opt-in](../docs/double-opt-in.md) |
| Map API errors to responses | [Error handling](../docs/error-handling.md) |
| Every script and route | [README.md](README.md) |

## AI assistant prompt

```
Add email sending to my FastAPI app (served with Uvicorn) with Elastic Email (REST API v4). Use the PyPI package
ElasticEmail, version 4.x (4.4.0 or newer, which adds the idempotency_key argument), imported as
`import ElasticEmail`, plus python-dotenv.
Read configuration from environment variables only, never hardcode keys: ELASTICEMAIL_API_KEY (exit with a
clear message if it is missing), EMAIL_FROM (a sender on a domain verified in Elastic Email),
ELASTICEMAIL_WEBHOOK_SECRET and ELASTICEMAIL_WEBHOOK_TOKEN.
At import time create `configuration = ElasticEmail.Configuration()`, set `configuration.api_key["apikey"]`
to the key, then create one `ElasticEmail.ApiClient(configuration)` and one `ElasticEmail.EmailsApi(api_client)`.
Routes: GET /health returns {"status": "ok"}.
POST /send takes a Pydantic model { to: str, subject: str, message: str } and an optional Idempotency-Key header
(`idempotency_key: Optional[str] = Header(None)`).
Register an exception handler for RequestValidationError that answers 400 {"error": "Missing required fields: ..."}
naming the missing fields, or 400 {"error": "Invalid request body"} otherwise.
Build ElasticEmail.EmailTransactionalMessageData(Recipients=ElasticEmail.TransactionalRecipient(To=[to]),
Content=ElasticEmail.EmailContent(From=EMAIL_FROM, Subject=subject,
Body=[ElasticEmail.BodyPart(ContentType="HTML", Content="<p>" + html.escape(message) + "</p>"), ElasticEmail.BodyPart(ContentType="PlainText", Content=message)])) and call
emails_api.emails_transactional_post(message, idempotency_key=key).
The key is the incoming Idempotency-Key header, or str(uuid.uuid4()) when there is none.
Model constructors take PascalCase keyword arguments; the response has snake_case attributes, so return
{"success": true, "transactionId": result.transaction_id, "messageId": result.message_id}.
On ElasticEmail.ApiException return a JSONResponse {"error": <the "Error" field of json.loads(e.body), or the
raw body>} with status_code e.status (500 if it is empty).
GET|POST /webhook (app.api_route) receives Elastic Email event notifications.
When ELASTICEMAIL_WEBHOOK_SECRET is set, read the raw body with `await request.body()` before any parsing and
verify the X-ElasticEmail-Signature header, which holds comma-separated v1=<hex> entries.
Each entry is the lowercase hex HMAC-SHA256, keyed with the secret, of
f"{X-ElasticEmail-Timestamp}\n{METHOD}\n{path+query}\n{raw body}", where path+query is the request target exactly
as received (the undecoded scope["raw_path"] plus "?" + scope["query_string"]) and the body is "" for GET.
Reject a timestamp that is not all digits or is more than 300 seconds from now, compare with hmac.compare_digest,
and answer 401 {"error": "Invalid signature"} on failure.
A verified POST carries the event as a JSON object in the body (400 {"error": "Invalid JSON body"} if it is not
one); a verified GET carries it in the query string.
Without the secret, compare the token query parameter to ELASTICEMAIL_WEBHOOK_TOKEN with hmac.compare_digest
(401 {"error": "Invalid token"} on mismatch) and read the event from the query string merged with the
form-encoded body, parsed with urllib.parse.parse_qs so python-multipart is not needed.
Lowercase the event keys. If there is no status (the test request sent when the webhook is saved), return
{"ok": true}; otherwise log status, to and transaction with CR/LF stripped and return
{"received": true, "status": status}.
```
