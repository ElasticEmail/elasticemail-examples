# Send your first email with Sinatra

Five minutes from a clean clone to a delivered email, from a single-file Sinatra 4 app that calls the
Elastic Email Ruby SDK (`ElasticEmail` gem) and runs on Puma.

## Prerequisites

- Ruby 3.1+ and Bundler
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
cd elasticemail-examples/ruby-elasticemail-examples

bundle install
cp .env.example .env
```

The Sinatra app uses the stack's `Gemfile` and `.env`; there is no separate install for it.

In a project of your own:

```ruby
# Gemfile
gem "ElasticEmail", "~> 4.5"
gem "dotenv", "~> 3.0"
gem "sinatra", "~> 4.0"
gem "sinatra-contrib", "~> 4.0"
gem "rackup", "~> 2.1"
gem "puma", "~> 6.4"
```

## 4. Set your environment variables

Edit `.env`:

```env
ELASTICEMAIL_API_KEY=your_api_key
EMAIL_FROM=Acme <hello@yourdomain.com>
CONTACT_EMAIL=team@yourdomain.com
ELASTICEMAIL_WEBHOOK_TOKEN=change_me
ELASTICEMAIL_WEBHOOK_SECRET=
PUBLIC_URL=http://localhost:3000
```

`sinatra_app/app.rb` loads `.env` with `dotenv/load` and exits with a clear message when
`ELASTICEMAIL_API_KEY` is missing. Full list in [docs/environment-variables.md](../docs/environment-variables.md).

## 5. Send an email

The top of `sinatra_app/app.rb` configures the SDK once:

```ruby
ElasticEmail.configure do |config|
  config.api_key["X-ElasticEmail-ApiKey"] = api_key
end

FROM = ENV.fetch("EMAIL_FROM", "Acme <hello@yourdomain.com>")

set :port, ENV.fetch("PORT", 3000).to_i
set :bind, "0.0.0.0"

EMAILS_API = ElasticEmail::EmailsApi.new
```

A `before` filter parses JSON request bodies into `@json_body`. The send route:

```ruby
post "/send" do
  body = @json_body || {}
  to = body["to"]
  subject = body["subject"]
  message = body["message"]

  unless to && subject && message
    halt 400, json(error: "Missing required fields: to, subject, message")
  end

  # Forward the client's Idempotency-Key so its retries can't send twice; otherwise use a new one.
  idempotency_key = request.env["HTTP_IDEMPOTENCY_KEY"].to_s
  idempotency_key = SecureRandom.uuid if idempotency_key.empty?

  begin
    result = EMAILS_API.emails_transactional_post(
      ElasticEmail::EmailTransactionalMessageData.new(
        recipients: ElasticEmail::TransactionalRecipient.new(to: [to]),
        content: ElasticEmail::EmailContent.new(
          from: FROM,
          subject: subject,
          body: [html_part("<p>#{message}</p>")]
        )
      ),
      idempotency_key: idempotency_key
    )
    json(success: true, transactionId: result.transaction_id, messageId: result.message_id)
  rescue ElasticEmail::ApiError => e
    api_error_response(e)
  end
end
```

`html_part` and `api_error_response` are helpers in the same file. `api_error_response` halts with
`{ "error": "<message from the API>" }` and the API's own status code (`e.code`).

## 6. Run it

From `ruby-elasticemail-examples/`, so that `.env` is found:

```bash
ruby sinatra_app/app.rb
```

The app listens on port 3000, or on `PORT` if you set it.

```bash
curl -X POST http://localhost:3000/send \
  -H "Content-Type: application/json" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Sinatra!"}'
```

```json
{ "success": true, "transactionId": "...", "messageId": "..." }
```

To retry a request safely, send it again with the same `Idempotency-Key` header
(`-H "Idempotency-Key: <your key>"`). The route forwards it to Elastic Email, which returns the
first response instead of sending twice. See
[Retrying safely](../docs/sending-email.md#retrying-safely-idempotency-key).

## What else is wired up

| Route | Does |
|---|---|
| `GET /health` | Answers `{ "status": "ok" }` |
| `GET\|POST /webhook` | Event notifications (signed with `ELASTICEMAIL_WEBHOOK_SECRET`, or `?token=` for unsigned webhooks) |
| `POST /inbound?token=` | Inbound mail, forwarded to `CONTACT_EMAIL` |
| `POST /double-optin/subscribe` | Stores the contact as Transactional and sends a confirmation link |
| `GET /double-optin/confirm?email=&token=` | Checks the HMAC token and adds the contact to `ELASTICEMAIL_LIST_NAME` |
| `GET\|POST /double-optin/webhook` | Confirms on a `Clicked` event for the confirm link (signed, or `?token=`) |

Both webhook routes go through the `webhook_event` helper: with `ELASTICEMAIL_WEBHOOK_SECRET` set, a
request without a valid `X-ElasticEmail-Signature`, or older than 5 minutes, gets 401. Create the
webhook with `ruby examples/webhooks.rb` and store the `SigningSecret` it prints.

## Next steps

| Do this | Read |
|---|---|
| Understand transactional vs bulk | [Sending email](../docs/sending-email.md) |
| React to opens, clicks and bounces | [Webhooks](../docs/webhooks.md) |
| Receive email, not just send it | [Inbound email](../docs/inbound-email.md) |
| Build a signup that confirms by email | [Double opt-in](../docs/double-opt-in.md) |
| Handle API failures | [Error handling](../docs/error-handling.md) |
| Every script and route | [README.md](README.md) |

## AI assistant prompt

```
Write a classic-style Sinatra 4 app in Ruby that sends email with Elastic Email.
Use the gems ElasticEmail ("~> 4.5"), sinatra ("~> 4.0"), sinatra-contrib ("~> 4.0", for sinatra/json),
rackup ("~> 2.1"), puma ("~> 6.4") and dotenv ("~> 3.0", require "dotenv/load").
Read the API key from ENV["ELASTICEMAIL_API_KEY"] and the verified sender from ENV["EMAIL_FROM"]; never hardcode keys or
addresses. Exit with a clear message when the API key is empty, then call
ElasticEmail.configure { |config| config.api_key["X-ElasticEmail-ApiKey"] = api_key } and create one
ElasticEmail::EmailsApi.new at load time. Listen on ENV["PORT"] (default 3000), bound to 0.0.0.0.
In a before filter, set content_type :json and, for application/json requests, keep the raw body in @raw_body and the
parsed JSON in @json_body.
POST /send takes { to, subject, message } and halts 400 with { error: "Missing required fields: to, subject, message" }
when one is missing. It calls emails_transactional_post with ElasticEmail::EmailTransactionalMessageData.new(
recipients: ElasticEmail::TransactionalRecipient.new(to: [to]), content: ElasticEmail::EmailContent.new(from:, subject:,
body: [ElasticEmail::BodyPart.new(content_type: "HTML", content: "<p>#{ERB::Util.html_escape(message)}</p>"), ElasticEmail::BodyPart.new(content_type: "PlainText", content: message)])).
Pass idempotency_key: as a keyword argument: the incoming Idempotency-Key header (request.env["HTTP_IDEMPOTENCY_KEY"])
when it is not empty, otherwise SecureRandom.uuid.
Answer json(success: true, transactionId: result.transaction_id, messageId: result.message_id).
Rescue ElasticEmail::ApiError and halt with status e.code (500 if nil) and { error }, where error is the "Error" field
parsed from e.response_body, falling back to e.message.
Add GET /health returning { status: "ok" }.
GET and POST /webhook verify Elastic Email webhooks. When ENV["ELASTICEMAIL_WEBHOOK_SECRET"] is set:
X-ElasticEmail-Signature holds comma-separated v1=<hex> entries, each the lowercase hex
OpenSSL::HMAC.hexdigest("SHA256", secret, message) where message is
"#{X-ElasticEmail-Timestamp}\n#{request.request_method}\n#{path+query}\n" followed by the raw body; take path+query
exactly as received from request.env["REQUEST_URI"], falling back to request.fullpath. Require a numeric timestamp no
more than 300 s from now, compare each entry with OpenSSL.secure_compare, and halt 401 { error: "Invalid signature" }
when none match. Then read the event from the JSON body (POST) or request.GET (GET), with lowercased keys.
When the secret is not set, compare params["token"] with ENV["ELASTICEMAIL_WEBHOOK_TOKEN"] using
Rack::Utils.secure_compare, halt 401 { error: "Invalid token" } on mismatch, and read the event from params.
Answer { ok: true } when status is empty (Elastic Email's test request), otherwise log status, to and transaction and
answer { received: true, status }.
```
