# Send your first email with Rails

Five minutes from a clean clone to a delivered email, from a Rails 7.2 API-only app that calls the
Elastic Email Ruby SDK (`ElasticEmail` gem) from its controllers. No database, no Action Mailer.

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

cp .env.example .env
cd rails_app
bundle install
```

The app reads `.env` from the parent folder (`ruby-elasticemail-examples/.env`), so one `.env`
serves both the standalone examples and this app.

In a Rails app of your own:

```ruby
# Gemfile
gem "ElasticEmail", "~> 4.5"
gem "dotenv-rails", "~> 3.0"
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

`config/initializers/elasticemail.rb` stops the app at boot when `ELASTICEMAIL_API_KEY` is missing.
Full list in [docs/environment-variables.md](../docs/environment-variables.md).

## 5. Send an email

The SDK is configured once, in `config/initializers/elasticemail.rb`:

```ruby
require "ElasticEmail"

api_key = ENV["ELASTICEMAIL_API_KEY"]
if api_key.nil? || api_key.empty?
  abort "ELASTICEMAIL_API_KEY is not set. Copy .env.example to .env and add your API key."
end

ElasticEmail.configure do |config|
  config.api_key["X-ElasticEmail-ApiKey"] = api_key
end
```

`config/routes.rb` maps `post "/send", to: "emails#send_email"` to this controller
(`app/controllers/emails_controller.rb`):

```ruby
class EmailsController < ApplicationController
  def send_email
    to = params[:to]
    subject = params[:subject]
    message = params[:message]

    unless to && subject && message
      return render json: { error: "Missing required fields: to, subject, message" }, status: :bad_request
    end

    # Forward the client's Idempotency-Key so its retries can't send twice; otherwise use a new one.
    idempotency_key = request.headers["Idempotency-Key"].presence || SecureRandom.uuid

    result = ElasticEmail::EmailsApi.new.emails_transactional_post(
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

    render json: { success: true, transactionId: result.transaction_id, messageId: result.message_id }
  rescue ElasticEmail::ApiError => e
    render_api_error(e)
  end
end
```

`FROM`, `html_part` and `render_api_error` live in `ApplicationController`. `FROM` is `EMAIL_FROM`,
`html_part` wraps a string in an HTML `BodyPart`, and `render_api_error` turns an
`ElasticEmail::ApiError` into `{ "error": "<message from the API>" }` with the API's own status code
(`e.code`).

## 6. Run it

From `rails_app/`:

```bash
bundle exec rails server -p 3000
```

```bash
curl -X POST http://localhost:3000/send \
  -H "Content-Type: application/json" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Rails!"}'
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
| `GET\|POST /webhook` | Event notifications (signed with `ELASTICEMAIL_WEBHOOK_SECRET`, or `?token=` for unsigned webhooks) |
| `POST /inbound?token=` | Inbound mail, forwarded to `CONTACT_EMAIL` |
| `POST /double-optin/subscribe` | Stores the contact as Transactional and sends a confirmation link |
| `GET /double-optin/confirm?email=&token=` | Checks the HMAC token and adds the contact to `ELASTICEMAIL_LIST_NAME` |
| `GET\|POST /double-optin/webhook` | Confirms on a `Clicked` event for the confirm link (signed, or `?token=`) |

The webhook routes share one check in `ApplicationController`: with `ELASTICEMAIL_WEBHOOK_SECRET`
set, a request without a valid `X-ElasticEmail-Signature`, or older than 5 minutes, gets 401.
Create the webhook with `ruby examples/webhooks.rb` (from `ruby-elasticemail-examples/`) and store
the `SigningSecret` it prints. Details in [rails_app/README.md](rails_app/README.md).

## Next steps

| Do this | Read |
|---|---|
| Understand transactional vs bulk | [Sending email](../docs/sending-email.md) |
| React to opens, clicks and bounces | [Webhooks](../docs/webhooks.md) |
| Receive email, not just send it | [Inbound email](../docs/inbound-email.md) |
| Build a signup that confirms by email | [Double opt-in](../docs/double-opt-in.md) |
| Handle API failures | [Error handling](../docs/error-handling.md) |
| Every route of the Rails app | [rails_app/README.md](rails_app/README.md) |
| Every script and route | [README.md](README.md) |

## AI assistant prompt

```
Add email sending with Elastic Email to a Rails 7.2 app (API-only controllers, no Action Mailer).
Use the gem ElasticEmail ("~> 4.5") and dotenv-rails ("~> 3.0"). Read the API key from
ENV["ELASTICEMAIL_API_KEY"] and the verified sender from ENV["EMAIL_FROM"]; never hardcode keys or addresses.
In config/initializers/elasticemail.rb, abort with a clear message when ELASTICEMAIL_API_KEY is empty, then call
ElasticEmail.configure { |config| config.api_key["X-ElasticEmail-ApiKey"] = api_key }.
Route POST /send to EmailsController#send_email. It takes JSON { to, subject, message } and answers 400 with
{ error: "Missing required fields: to, subject, message" } when one is missing. It calls
ElasticEmail::EmailsApi.new.emails_transactional_post with ElasticEmail::EmailTransactionalMessageData.new(
recipients: ElasticEmail::TransactionalRecipient.new(to: [to]), content: ElasticEmail::EmailContent.new(from:, subject:,
body: [ElasticEmail::BodyPart.new(content_type: "HTML", content: "<p>#{ERB::Util.html_escape(message)}</p>"), ElasticEmail::BodyPart.new(content_type: "PlainText", content: message)])).
Pass idempotency_key: as a keyword argument: the incoming Idempotency-Key request header when present, otherwise
SecureRandom.uuid.
Answer { success: true, transactionId: result.transaction_id, messageId: result.message_id }.
Rescue ElasticEmail::ApiError and answer { error } with status e.code (500 if nil), where error is the "Error" field
parsed from e.response_body, falling back to e.message.
Add GET /health returning { status: "ok" }.
Route GET and POST /webhook to a controller with a before_action that verifies Elastic Email webhooks. When
ENV["ELASTICEMAIL_WEBHOOK_SECRET"] is set: X-ElasticEmail-Signature holds comma-separated v1=<hex> entries, each the
lowercase hex OpenSSL::HMAC.hexdigest("SHA256", secret, message) where message is
"#{X-ElasticEmail-Timestamp}\n#{request.request_method}\n#{path+query}\n" followed by the raw body
(request.raw_post); take path+query exactly as received from request.env["REQUEST_URI"], falling back to
request.original_fullpath. Require a numeric timestamp no more than 300 s from now, compare each entry with
OpenSSL.secure_compare, and answer 401 { error: "Invalid signature" } when none match. Then read the event from the
JSON body (POST) or request.query_parameters (GET), with lowercased keys.
When the secret is not set, compare params[:token] with ENV["ELASTICEMAIL_WEBHOOK_TOKEN"] using
ActiveSupport::SecurityUtils.secure_compare, answer 401 { error: "Invalid token" } on mismatch, and read the event
from params.
In the action, answer { ok: true } when status is empty (Elastic Email's test request), otherwise log status, to and
transaction and answer { received: true, status }.
```
