# Send your first email with Axum

Five minutes from a clean clone to a delivered email from an Axum 0.8 server, calling the Elastic
Email Rust SDK on Tokio.

## Prerequisites

- Rust 1.75+ with Cargo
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

The app is the `axum_app` binary of the stack's crate (`[[bin]]` in `Cargo.toml`, source in
`axum_app/src/main.rs`), so it shares the dependencies and the helpers in `src/lib.rs`:

```bash
git clone https://github.com/ElasticEmail/elasticemail-examples.git
cd elasticemail-examples/rust-elasticemail-examples

cargo build          # first build fetches the SDK from crates.io
cp .env.example .env
```

In a project of your own, the send route needs these crates:

```toml
[dependencies]
ElasticEmail = "4.5"
tokio = { version = "1", features = ["full"] }
axum = "0.8"
serde = { version = "1", features = ["derive"] }
serde_json = "1"
uuid = { version = "1", features = ["v4"] }
dotenvy = "0.15"
```

The webhook routes also use `hmac`, `sha2`, `hex`, `subtle` and `url`; the versions are in
`Cargo.toml`.

## 4. Set your environment variables

Edit `.env`:

```env
ELASTICEMAIL_API_KEY=your_api_key
EMAIL_FROM=Acme <hello@yourdomain.com>
CONTACT_EMAIL=team@yourdomain.com
PUBLIC_URL=http://localhost:3000
```

`config()` in `src/lib.rs` loads the file with `dotenvy` and exits with a clear message when the key
is missing. `PORT` changes the port (default 3000). Full list in
[docs/environment-variables.md](../docs/environment-variables.md).

## 5. Send an email

`main()` builds the SDK `Configuration` once and shares it with every handler through
`Arc<AppState>`:

```rust
let config = config();
let from = from();
let state = Arc::new(AppState {
    config,
    contact_email: env_or("CONTACT_EMAIL", &from),
    from,
    // ...
});

let app = Router::new()
    .route("/health", get(health))
    .route("/send", post(send))
    // ...
    .with_state(state);
```

The `send` handler:

```rust
#[derive(Deserialize)]
struct SendRequest {
    to: Option<String>,
    subject: Option<String>,
    message: Option<String>,
}

async fn send(State(state): State<Arc<AppState>>, headers: HeaderMap, Json(body): Json<SendRequest>) -> ApiResult {
    let (Some(to), Some(subject), Some(message)) = (body.to, body.subject, body.message) else {
        return Err(bad_request("Missing required fields: to, subject, message"));
    };
    if to.is_empty() || subject.is_empty() || message.is_empty() {
        return Err(bad_request("Missing required fields: to, subject, message"));
    }

    let content = EmailContent {
        subject: Some(subject),
        body: Some(vec![html_part(format!("<p>{}</p>", message))]),
        ..EmailContent::new(state.from.clone())
    };
    let data = EmailTransactionalMessageData::new(TransactionalRecipient::new(vec![to]), content);

    // Forward the caller's Idempotency-Key so its retries can't send twice; otherwise use a new one.
    let idempotency_key = headers
        .get("idempotency-key")
        .and_then(|v| v.to_str().ok())
        .filter(|v| !v.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

    let result = emails_api::emails_transactional_post_with_idempotency_key(&state.config, data, Some(&idempotency_key))
        .await
        .map_err(api_error)?;
    Ok(Json(json!({
        "success": true,
        "transactionId": result.transaction_id,
        "messageId": result.message_id,
    })))
}
```

API calls are free functions in a module (`emails_api::...`) taking `&Configuration`, and models use
`::new(required_fields)` plus struct update syntax (`..`) for the optional ones. `html_part()` wraps
the HTML in a `BodyPart` with `BodyContentType::Html`. `api_error()` turns an SDK error into the API's
status code and the message from `{"Error": "..."}`, answered as `{"error": "..."}`; anything that is
not an API response becomes a 500.

## 6. Run it

From `rust-elasticemail-examples/`:

```bash
cargo run --bin axum_app
```

```bash
curl -X POST http://localhost:3000/send \
  -H "Content-Type: application/json" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Axum!"}'
```

```json
{ "success": true, "transactionId": "...", "messageId": "..." }
```

To retry a send safely, pass your own key. The same key with the same body within 24 hours returns
the first response instead of sending again:

```bash
curl -X POST http://localhost:3000/send \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-1042-receipt" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Axum!"}'
```

## What else is wired up

| Route | Does |
|---|---|
| `GET /health` | Answers `{"status": "ok"}` |
| `GET /webhook`, `POST /webhook` | Event notifications (signed with `ELASTICEMAIL_WEBHOOK_SECRET`, or `?token=` matching `ELASTICEMAIL_WEBHOOK_TOKEN` for unsigned webhooks) |
| `POST /inbound?token=` | Inbound mail, forwarded to `CONTACT_EMAIL` |
| `POST /double-optin/subscribe` | Stores the contact as Transactional and emails a signed confirm link |
| `GET /double-optin/confirm?email=&token=` | Checks the link and adds the contact to `ELASTICEMAIL_LIST_NAME` (redirects to `CONFIRM_REDIRECT_URL` when set) |
| `GET /double-optin/webhook`, `POST /double-optin/webhook` | Confirms on a `Clicked` event for the confirm link |

The webhook handlers take the body as raw `Bytes` and the request target from `OriginalUri`, because
the signature covers both exactly as sent; `read_webhook()` in `src/lib.rs` does the check. To create
a signed webhook and get its secret, run `cargo run --example webhooks`. Elastic Email sends a test
event when the webhook is saved, so the URL must be publicly reachable at that point.

## Next steps

| Do this | Read |
|---|---|
| Understand transactional vs bulk | [Sending email](../docs/sending-email.md) |
| Retry without sending twice | [Retrying safely](../docs/sending-email.md#retrying-safely-idempotency-key) |
| React to opens, clicks and bounces | [Webhooks](../docs/webhooks.md) |
| Build a signup that confirms by email | [Double opt-in](../docs/double-opt-in.md) |
| Handle API errors | [Error handling](../docs/error-handling.md) |
| Every example and route | [README.md](README.md) |

## AI assistant prompt

```
Add Elastic Email sending to an Axum 0.8 server on Tokio (Rust 1.75+).
Use the crates.io crate ElasticEmail = "4.5" (the official Elastic Email Rust SDK), with tokio (features = ["full"]),
axum = "0.8", serde (derive), serde_json, uuid (features = ["v4"]) and dotenvy.
Read ELASTICEMAIL_API_KEY and EMAIL_FROM from environment variables (load .env with dotenvy::dotenv().ok()); never
hardcode keys or addresses, and exit at startup when the key is missing. EMAIL_FROM must be an address on a domain
verified in Elastic Email.
Build the SDK configuration once: ElasticEmail::apis::configuration::Configuration { api_key: Some(ApiKey { prefix:
None, key }), ..Default::default() }, and share it with the handlers in an Arc<AppState> passed through
Router::with_state.
GET /health returns {"status": "ok"}.
POST /send takes Json<SendRequest> with optional to, subject and message fields and answers 400 with
{"error": "Missing required fields: to, subject, message"} when one is missing or empty.
Read the idempotency-key header from HeaderMap; when it is absent or empty, use uuid::Uuid::new_v4().to_string().
Build EmailContent { subject: Some(subject), body: Some(vec![BodyPart { content: Some(format!("<p>{}</p>", html_escape(&message))),
..BodyPart::new(BodyContentType::Html) }, BodyPart { content: Some(message.clone()), ..BodyPart::new(BodyContentType::PlainText) }]) (html_escape is a small helper that replaces & < > " '), ..EmailContent::new(from) } and
EmailTransactionalMessageData::new(TransactionalRecipient::new(vec![to]), content), then call
emails_api::emails_transactional_post_with_idempotency_key(&config, data, Some(&idempotency_key)).await.
On success return {"success": true, "transactionId": result.transaction_id, "messageId": result.message_id}.
On Err, match ElasticEmail::apis::Error::ResponseError(r): answer with r.status and {"error": message}, where message
is the "Error" field of the JSON in r.content (or r.content itself); any other error variant is a 500 with its
Display text.
Route GET and POST /webhook to one handler that takes Method, OriginalUri, HeaderMap and the raw body as Bytes.
When ELASTICEMAIL_WEBHOOK_SECRET is set, verify the X-ElasticEmail-Signature header: it holds comma-separated
v1=<hex> entries, each the lowercase hex HMAC-SHA256 (hmac 0.12 + sha2 0.10, key = the secret) of
"{timestamp}\n{METHOD}\n{target}\n" followed by the raw body bytes, where timestamp is the X-ElasticEmail-Timestamp
header and target is uri.path_and_query() as received, still URL-encoded.
Reject timestamps more than 300 seconds from the current time, compare with subtle::ConstantTimeEq, and answer 401
with {"error": "Invalid signature"} on failure.
When the secret is not set, compare the ?token= query parameter with ELASTICEMAIL_WEBHOOK_TOKEN using
subtle::ConstantTimeEq and answer 401 with {"error": "Invalid token"} on mismatch.
Then build the event from the query string plus the JSON body (or form body), with lower-cased field names and JSON
nulls as empty strings. When status is empty, answer {"ok": true}; otherwise log status, to and transaction (strip
\r and \n first) and answer {"received": true, "status": status}.
```
