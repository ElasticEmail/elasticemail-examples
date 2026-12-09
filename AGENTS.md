# AGENTS.md

Guidance for coding agents working in this repository, or copying examples out of it into another
project. Humans: start with [README.md](README.md).

## What this repository is

Runnable examples for the Elastic Email REST API v4 (`https://api.elasticemail.com/v4`), one folder
per stack, 24 stacks in total. Every stack implements the same use cases with the same route shapes, so
code you learn in one stack maps directly to the others.

- Use case to source file, for every stack: [examples.json](examples.json)
- SDK method name for each use case, in every language: [docs/api-map.md](docs/api-map.md)
- Concepts (webhooks, inbound, double opt-in, deliverability): [docs/](docs/README.md)
- Everything in one file: [llms-full.txt](llms-full.txt)

## Layout

```
<stack>-elasticemail-examples/
  README.md          reference: every example and route for the stack
  QUICKSTART.md      tutorial: five minutes to a delivered email
  .env.example
  typescript/  javascript/     JS-family stacks ship both variants with identical behavior
  examples/                    standalone scripts, one per use case (non-JS stacks and Node.js/Express/Hono/Bun)
  <framework>_app/             a server app exposing the use cases as HTTP routes
serverless-elasticemail-examples/<platform>/   one small deployable per platform
smtp-elasticemail-examples/<service>/          SMTP relay setup for a platform or framework (docs; nodejs/ has one script)
email-templates-elasticemail-examples/<lib>/   render HTML + text with React Email or MJML, then send
ai-agents-elasticemail-examples/<framework>/   a send_email tool for LLM agents, with a recipient allowlist
queues-elasticemail-examples/<queue>/          send from background jobs: retries, permanent vs retryable errors
integrations-elasticemail-examples/<tool>/     send the emails another library or service triggers: Better Auth, Stripe webhooks
docs/                          language-neutral guides
scripts/build-agent-files.mjs  regenerates examples.json and llms-full.txt
```

Each stack is self-contained. There is no root package, workspace or shared build.

## Rules that are easy to get wrong

- **Configuration comes from environment variables only.** Never hardcode an API key, sender or
  recipient. Required: `ELASTICEMAIL_API_KEY`, `EMAIL_FROM`, `EMAIL_TO`. Full list:
  [docs/environment-variables.md](docs/environment-variables.md).
- **`EMAIL_FROM` must belong to a domain verified on the account.** Most "the send returned 200 but
  nothing arrived" and most 4xx failures on send come from an unverified sender.
- **Webhook signing is opt-in, chosen when the webhook is created, and needs a PRO plan.** On PRO,
  create webhooks with
  `EnableSigning: true` and `DeliveryMethod: "PostJson"` (SDKs 4.3.0+): each request is then a `POST`
  with a JSON body and an `X-ElasticEmail-Signature: v1=<hex>` header, the HMAC-SHA256 of
  `{X-ElasticEmail-Timestamp}\n{METHOD}\n{raw path+query}\n{raw body}` keyed with the `SigningSecret`
  that the create call returns **once** (store it as `ELASTICEMAIL_WEBHOOK_SECRET`). Verify against the
  raw body, reject timestamps more than 5 minutes off, compare in constant time, 401 on mismatch.
  Webhooks created without signing (the default, and all older ones) are unsigned **GET** requests
  with the data in the query string (`status`, `to`, `transaction`, `messageid`, `category`,
  `target`); protect those with a shared `?token=` secret and a constant-time compare. Either way,
  answer 2xx quickly. On non-PRO plans only the unsigned `?token=` route is available. Details:
  [docs/webhooks.md](docs/webhooks.md).
- **Saving a webhook fires a test event** (`to=test@test.com`, `messageid=abc1234`). Elastic Email only
  saves the webhook if that request gets a 2xx (a new signed webhook also accepts 401/403, since the
  endpoint doesn't have the secret yet), so the URL must be publicly reachable at save time.
- **Inbound email is a form POST**, not JSON: `from_email`, `subject`, `body_text`, `body_html`,
  `att1_name`, `att1_content`, ... It is not signed: protect it with a `?token=` check.
- **Transactional vs bulk:** `POST /emails/transactional` for one message to personal recipients,
  `POST /emails` for one bulk job with per-recipient merge fields. Transactional returns `TransactionID`
  and `MessageID`; bulk returns only a `TransactionID` for the whole job.
- **Retried sends need an `Idempotency-Key`.** A send that timed out may have gone through, so a
  plain retry can deliver twice. Pass a key (SDKs 4.4.0+; TS: `emailsTransactionalPost(message, key)`,
  every language in [docs/api-map.md](docs/api-map.md#idempotency-key)): one key per logical send,
  created before the first attempt (a UUID, or a job/event/run id in a background job), reused only
  for that send's retries with a byte-identical body, never derived from the attempt number. Same
  key + same body within 24 h returns the stored response with `Idempotency-Replayed: true`; a
  different body is a 422 (a bug, don't retry); 409 means the first request is still running and
  503 means retry after `Retry-After` with the same key. Details:
  [docs/sending-email.md](docs/sending-email.md#retrying-safely-idempotency-key).
- **Errors** come back as `{"Error": "message"}` with a 4xx/5xx status. Server examples answer
  `{ "error": "<message>" }` with the same status. See [docs/error-handling.md](docs/error-handling.md).
- **SMTP uses its own credentials.** Host `smtp.elasticemail.com`, port 2525 (or 587/25) with
  STARTTLS, 465 with implicit TLS. Username and password come from Settings > SMTP in the dashboard;
  the password is not the API key. Env vars: `ELASTICEMAIL_SMTP_HOST`, `ELASTICEMAIL_SMTP_PORT`,
  `ELASTICEMAIL_SMTP_USERNAME`, `ELASTICEMAIL_SMTP_PASSWORD`. The SMTP section is
  [smtp-elasticemail-examples/](smtp-elasticemail-examples/README.md); the `From` rule above applies there too.
- **Sub-account creation affects billing.** The sub-accounts example is read-only unless
  `CREATE_SUBACCOUNT=true`. Keep it that way.

## Conventions every stack follows

- Server apps expose the same routes: `POST /send` takes `{ to, subject, message }` and answers
  `{ success, transactionId, messageId }`. It forwards an incoming `Idempotency-Key` request header
  to Elastic Email (checked only for being non-empty) and generates a new key when there is none, so
  the app's own clients can retry safely.
- Every standalone basic send creates an idempotency key with the language's standard library,
  passes it, and prints it next to the `TransactionID`. Most server apps also expose `GET /health`, which answers
  `{ status: "ok" }`.
- Sends set both an HTML and a plain-text body.
- JS-family stacks ship `typescript/` and `javascript/`, except NestJS, which is TypeScript only
  (it depends on decorators).
- SDK versions are pinned to the 4.5 line across all stacks. JS/TS stacks use
  `@elasticemail/elasticemail-client-ts-axios`; Elixir has no SDK and calls the REST API with Req.
- SDK method names follow the OpenAPI spec, spelled per language (`emailsTransactionalPost`,
  `emails_transactional_post`, `EmailsTransactionalPostAsync`, ...). Look them up in
  [docs/api-map.md](docs/api-map.md) instead of guessing.

## Checking your change

There are no unit tests: the examples call the live API. Check that the code compiles and that
the stack's own checks pass:

| Stack | Check |
|---|---|
| JS/TS stacks (in `typescript/` or `javascript/`) | `npm install && npm run typecheck` (Astro and SvelteKit: `npm run check`) |
| SMTP `nodejs/` | `node --check send.mjs` |
| Template, AI agent, queue and integration sections | `npm install && npm run typecheck` in each subproject |
| Serverless platforms | `npm install && npm run typecheck` in the platform folder; Deno/Supabase: `deno check` |
| Python | `pip install -r requirements.txt && python -m py_compile examples/*.py` |
| Ruby | `bundle install && ruby -c examples/*.rb` |
| Go | `go vet ./...` |
| Java, Kotlin | `mvn -q compile` |
| .NET | `dotnet build` |
| Rust | `cargo check --examples` |
| Elixir | `mix compile` |
| PHP / Laravel | `composer install && php -l` on changed files |

CI ([.github/workflows/check.yml](.github/workflows/check.yml)) runs these checks in Docker on every pull
request, for each project the PR touches; `node scripts/ci-projects.mjs` lists the projects and the
exact commands, and per-project exceptions go in [.github/ci/projects.json](.github/ci/projects.json).

To actually send, put real values in `.env` and follow the stack's README. Never commit `.env`.

## Editing docs and READMEs

- Stack `README.md` H1: `<Stack> Email API Examples - Elastic Email`. Stack `QUICKSTART.md` H1:
  `Send your first email with <Stack>`. Serverless platform README H1:
  `Send Email from <Platform> - Elastic Email API`. Nested framework app README H1:
  `<Framework> Email Example - Elastic Email API`. SMTP integration README H1:
  `Send Email from <Service> with SMTP - Elastic Email`. Subprojects of the template, AI agent,
  queue and integration sections: `Send Email from <Library> - Elastic Email API` (templates: `Send <Library> Email Templates - Elastic Email API`).
- Write a lede that is specific to the stack (name the SDK and runtime). Do not copy it from another stack.
- The first Resources bullet links to https://elasticemail.com/email-api.
- SMTP pages link [SMTP settings](https://docs.elasticemail.com/knowledge-base/api-and-smtp/smtp-settings)
  once, where the reader creates SMTP credentials.
- Link [How to verify your domain](https://docs.elasticemail.com/docs/verify-domain)
  and [API settings](https://docs.elasticemail.com/docs/create-api-key) once each per page,
  at the step where the reader needs them.
- Send readers who need Elastic Email support to the chat widget on
  [elasticemail.com](https://elasticemail.com), not to the help center.
- Never put prices or sending-volume figures in the repo. Link to https://elasticemail.com/email-api-pricing.
- After adding or renaming an example, run `node scripts/build-agent-files.mjs` and commit the
  regenerated `examples.json` and `llms-full.txt`.

## Adding a stack

See [CONTRIBUTING.md](CONTRIBUTING.md#adding-a-stack).
