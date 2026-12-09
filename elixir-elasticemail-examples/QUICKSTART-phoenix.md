# Send your first email with Phoenix

Five minutes from a clean clone to a delivered email from a Phoenix app. There is no official Elixir
SDK, so the controllers call the REST API through a small `ElasticEmail` module built on
[Req](https://hex.pm/packages/req), served by Phoenix with the Bandit adapter.

## Prerequisites

- Elixir 1.15+ (OTP 25+)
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
cd elasticemail-examples/elixir-elasticemail-examples

cp .env.example .env
cd phoenix_app
mix deps.get
```

`phoenix_app/mix.exs` pulls in Phoenix, Bandit, Jason and Req, and takes the `ElasticEmail` module
from the parent folder as a path dependency:

```elixir
defp deps do
  [
    {:phoenix, "~> 1.7"},
    {:bandit, "~> 1.5"},
    {:jason, "~> 1.4"},
    {:req, "~> 0.5"},
    # ElasticEmail client and ElasticEmail.Env from the parent folder
    {:elasticemail_examples, path: ".."}
  ]
end
```

In a Phoenix project of your own, add `{:req, "~> 0.5"}` and copy `lib/elastic_email.ex`,
`lib/elastic_email/env.ex` and `lib/elastic_email/webhook.ex` from `elixir-elasticemail-examples/`.

## 4. Set your environment variables

Edit `.env` in `elixir-elasticemail-examples/`:

```env
ELASTICEMAIL_API_KEY=your_api_key
EMAIL_FROM=Acme <hello@yourdomain.com>
CONTACT_EMAIL=team@yourdomain.com
PUBLIC_URL=http://localhost:3000
```

`phoenix_app/config/runtime.exs` loads `../.env` (or `./.env`), lets variables already in the
environment win, and stops with a clear message when the key is missing. One file serves both the
scripts and the server. `PORT` changes the port (default 3000). Full list in
[docs/environment-variables.md](../docs/environment-variables.md).

## 5. Send an email

The `ElasticEmail` module sends the key in the `X-ElasticEmail-ApiKey` header. JSON keys are the
PascalCase names straight from the API reference, and `send_transactional/2` adds the
`Idempotency-Key` header:

```elixir
def send_transactional(data, idempotency_key) do
  request(:post, "/emails/transactional",
    json: data,
    headers: [{"idempotency-key", idempotency_key}]
  )
end
```

`PhoenixAppWeb.EmailController` handles `POST /send`:

```elixir
defmodule PhoenixAppWeb.EmailController do
  use Phoenix.Controller, formats: [:json]
  import PhoenixAppWeb.Helpers

  def send_email(conn, %{"to" => to, "subject" => subject, "message" => message})
      when to != "" and subject != "" and message != "" do
    # Forward the client's Idempotency-Key so its retries can't send twice; otherwise use a new one.
    idempotency_key =
      case get_req_header(conn, "idempotency-key") do
        [key | _] when key != "" -> key
        _ -> ElasticEmail.new_idempotency_key()
      end

    case ElasticEmail.send_transactional(
           %{
             "Recipients" => %{"To" => [to]},
             "Content" => %{
               "From" => ElasticEmail.Env.from(),
               "Subject" => subject,
               "Body" => [%{"ContentType" => "HTML", "Content" => "<p>#{message}</p>"}]
             }
           },
           idempotency_key
         ) do
      {:ok, data} ->
        json(conn, %{
          success: true,
          transactionId: data["TransactionID"],
          messageId: data["MessageID"]
        })

      error ->
        api_error(conn, error)
    end
  end

  def send_email(conn, _params) do
    conn
    |> put_status(400)
    |> json(%{error: "Missing required fields: to, subject, message"})
  end
end
```

Results are `{:ok, body}` for 2xx and `{:error, status, body}` otherwise, with `{:error, 0, reason}`
for a transport failure. `api_error/2` in `PhoenixAppWeb.Helpers` answers with the API's status code
(500 for a transport failure) and the message from `%{"Error" => "message"}` under `error`.

## 6. Run it

From `phoenix_app/`:

```bash
mix phx.server
```

```bash
curl -X POST http://localhost:3000/send \
  -H "Content-Type: application/json" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Phoenix!"}'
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
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Phoenix!"}'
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

The endpoint's `Plug.Parsers` uses `ElasticEmail.Webhook.read_body/2` as its body reader, so the raw
body is still there for the signature check after parsing. To create a signed webhook and get its
secret, run `mix run examples/webhooks.exs` from `elixir-elasticemail-examples/`. Elastic Email sends
a test event when the webhook is saved, so the URL must be publicly reachable at that point.

## Next steps

| Do this | Read |
|---|---|
| Understand transactional vs bulk | [Sending email](../docs/sending-email.md) |
| Retry without sending twice | [Retrying safely](../docs/sending-email.md#retrying-safely-idempotency-key) |
| React to opens, clicks and bounces | [Webhooks](../docs/webhooks.md) |
| Build a signup that confirms by email | [Double opt-in](../docs/double-opt-in.md) |
| Find the REST path for any operation | [API map](../docs/api-map.md) |
| Every script and route | [README.md](README.md) |

## AI assistant prompt

```
Add Elastic Email sending to a Phoenix 1.7+ application (Elixir 1.15+, Bandit adapter) without an SDK: there is no
official Elixir SDK, so call the REST API v4 directly with Req.
Add the Hex dependencies {:req, "~> 0.5"} and {:jason, "~> 1.4"}.
Read ELASTICEMAIL_API_KEY and EMAIL_FROM from environment variables; never hardcode keys or addresses, and raise at
startup in config/runtime.exs when the key is missing. EMAIL_FROM must be an address on a domain verified in
Elastic Email.
Write an ElasticEmail module whose new/0 returns Req.new(base_url: "https://api.elasticemail.com/v4",
headers: [{"X-ElasticEmail-ApiKey", api_key}]). Every call returns {:ok, body} for a 2xx status,
{:error, status, body} for any other status, and {:error, 0, Exception.message(exception)} for a transport failure.
API error bodies have the shape %{"Error" => "message"}.
send_transactional(data, idempotency_key) does POST /emails/transactional with json: data and the header
{"idempotency-key", idempotency_key}; a 2xx body contains "TransactionID" and "MessageID".
GET /health returns %{status: "ok"}.
POST /send takes JSON { to, subject, message } and answers 400 with
%{error: "Missing required fields: to, subject, message"} when a field is missing or empty.
Take the Idempotency-Key from get_req_header(conn, "idempotency-key"); when it is absent or empty, generate one with
:crypto.strong_rand_bytes(16) |> Base.encode16(case: :lower).
Send %{"Recipients" => %{"To" => [to]}, "Content" => %{"From" => from, "Subject" => subject,
"Body" => [%{"ContentType" => "HTML", "Content" => "<p>#{Plug.HTML.html_escape(message)}</p>"}, %{"ContentType" => "PlainText", "Content" => message}]}} and answer
%{success: true, transactionId: data["TransactionID"], messageId: data["MessageID"]}.
On {:error, status, body} answer with status (500 when it is not in 400..599) and %{error: message}, where message is
body["Error"] when present.
Route GET and POST /webhook to one action. In the endpoint, give Plug.Parsers (parsers: [:urlencoded, :json],
pass: ["*/*"], json_decoder: Jason) a body_reader that keeps the raw body in conn.assigns.raw_body.
When ELASTICEMAIL_WEBHOOK_SECRET is set, verify the X-ElasticEmail-Signature header: it holds comma-separated
v1=<hex> entries, each the lowercase hex of :crypto.mac(:hmac, :sha256, secret,
[timestamp, "\n", conn.method, "\n", target, "\n", raw_body]), where timestamp is the X-ElasticEmail-Timestamp header
and target is conn.request_path, plus "?" <> conn.query_string when the query string is not empty.
Reject timestamps more than 300 seconds from the current time, compare with Plug.Crypto.secure_compare/2, and answer
401 with %{error: "Invalid signature or token"} on failure; read the event from the JSON body (POST) or the query
string (GET).
When the secret is not set, compare the ?token= query parameter with ELASTICEMAIL_WEBHOOK_TOKEN using
Plug.Crypto.secure_compare/2, answer 401 on mismatch, and merge the query and form fields into the event.
Lower-case the event's keys. When status is empty, answer %{ok: true}; otherwise log status, to and transaction
(strip \r and \n first) and answer %{received: true, status: status}.
```
