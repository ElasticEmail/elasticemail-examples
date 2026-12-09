# Send your first email with Flask

Five minutes from a clean clone to a delivered email, sent from a Flask 3 route through the Elastic
Email Python SDK. The app is a single file, `examples/flask_app.py`.

## Prerequisites

- Python 3.11+
- Flask 3.0+ (installed from `requirements.txt` in step 3)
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
pip install ElasticEmail python-dotenv flask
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

The `/send` route validates the JSON body, forwards the caller's `Idempotency-Key` header (or
creates a new one) and returns the ids from the API:

```python
@app.route("/send", methods=["POST"])
def send_email():
    data = request.get_json(silent=True) or {}
    to = data.get("to")
    subject = data.get("subject")
    message = data.get("message")

    if not all([to, subject, message]):
        return jsonify({"error": "Missing required fields: to, subject, message"}), 400

    # Forward the client's Idempotency-Key so its retries can't send twice; otherwise use a new one.
    idempotency_key = request.headers.get("Idempotency-Key") or str(uuid.uuid4())

    try:
        result = send_html(to, subject, "<p>{}</p>".format(message), idempotency_key=idempotency_key)
        return jsonify({"success": True, "transactionId": result.transaction_id, "messageId": result.message_id})
    except ElasticEmail.ApiException as e:
        return api_error(e)
```

Model constructors take PascalCase keyword arguments (`ContentType=`, `From=`), while responses
expose snake_case attributes (`result.transaction_id`). `api_error()` turns an `ApiException` into
`{ "error": "<message from the API>" }` with the API's own status code.

## 6. Run it

```bash
python examples/flask_app.py
```

```bash
curl -X POST http://localhost:3000/send \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Flask!"}'
```

```json
{ "success": true, "transactionId": "...", "messageId": "..." }
```

The `Idempotency-Key` header is optional. A retry that reuses the same key and body within 24 hours gets
the stored response back instead of sending a second email. Set `FLASK_DEBUG=1` to run with Flask's debugger and reloader.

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
| Every script and route | [README.md](README.md) |

## AI assistant prompt

```
Add email sending to my Flask 3 app with Elastic Email (REST API v4). Use the PyPI package ElasticEmail,
version 4.x (4.4.0 or newer, which adds the idempotency_key argument), imported as `import ElasticEmail`,
plus python-dotenv.
Read configuration from environment variables only, never hardcode keys: ELASTICEMAIL_API_KEY (exit with a
clear message if it is missing), EMAIL_FROM (a sender on a domain verified in Elastic Email),
ELASTICEMAIL_WEBHOOK_SECRET and ELASTICEMAIL_WEBHOOK_TOKEN.
At import time create `configuration = ElasticEmail.Configuration()`, set `configuration.api_key["apikey"]`
to the key, then create one `ElasticEmail.ApiClient(configuration)` and one `ElasticEmail.EmailsApi(api_client)`.
Routes: GET /health returns {"status": "ok"}.
POST /send reads the JSON body { to, subject, message } with request.get_json(silent=True) and answers 400
{"error": "Missing required fields: to, subject, message"} if any is empty.
It builds ElasticEmail.EmailTransactionalMessageData(Recipients=ElasticEmail.TransactionalRecipient(To=[to]),
Content=ElasticEmail.EmailContent(From=EMAIL_FROM, Subject=subject,
Body=[ElasticEmail.BodyPart(ContentType="HTML", Content="<p>" + html.escape(message) + "</p>"), ElasticEmail.BodyPart(ContentType="PlainText", Content=message)])) and calls
emails_api.emails_transactional_post(message, idempotency_key=key).
The key is the incoming Idempotency-Key request header, or str(uuid.uuid4()) when there is none.
Model constructors take PascalCase keyword arguments; the response has snake_case attributes, so return
{"success": true, "transactionId": result.transaction_id, "messageId": result.message_id}.
On ElasticEmail.ApiException return {"error": <the "Error" field of json.loads(e.body), or the raw body>}
with status e.status (500 if it is empty).
GET|POST /webhook receives Elastic Email event notifications.
When ELASTICEMAIL_WEBHOOK_SECRET is set, read the raw body with request.get_data() before any parsing and verify
the X-ElasticEmail-Signature header, which holds comma-separated v1=<hex> entries.
Each entry is the lowercase hex HMAC-SHA256, keyed with the secret, of
f"{X-ElasticEmail-Timestamp}\n{METHOD}\n{path+query}\n{raw body}", where path+query is the request target exactly
as received (environ RAW_URI or REQUEST_URI, else the URL-quoted SCRIPT_NAME + PATH_INFO plus "?" + QUERY_STRING)
and the body is "" for GET.
Reject a timestamp that is not all digits or is more than 300 seconds from now, compare with hmac.compare_digest,
and answer 401 {"error": "Invalid signature"} on failure.
A verified POST carries the event as a JSON object in the body (400 {"error": "Invalid JSON body"} if it is not
one); a verified GET carries it in the query string.
Without the secret, compare request.args["token"] to ELASTICEMAIL_WEBHOOK_TOKEN with hmac.compare_digest
(401 {"error": "Invalid token"} on mismatch) and read the event from the query string and form fields.
Lowercase the event keys. If there is no status (the test request sent when the webhook is saved), return
{"ok": true}; otherwise log status, to and transaction with CR/LF stripped and return
{"received": true, "status": status}.
```
