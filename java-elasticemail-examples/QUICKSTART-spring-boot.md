# Send your first email with Spring Boot

Five minutes from a clean clone to a delivered email from a Spring Boot 3.4 app, calling the Elastic
Email Java SDK from a plain `@RestController`.

## Prerequisites

- Java 17+ and Maven 3.8+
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

The app is a standalone Maven project with its own `pom.xml` (parent `spring-boot-starter-parent`
3.4.0, plus `spring-boot-starter-web`):

```bash
git clone https://github.com/ElasticEmail/elasticemail-examples.git
cd elasticemail-examples/java-elasticemail-examples/spring_boot_app
```

In a Spring Boot project of your own, add the SDK from Maven Central:

```xml
<dependency>
  <groupId>com.elasticemail</groupId>
  <artifactId>elasticemail</artifactId>
  <version>4.5.1</version>
</dependency>
```

## 4. Set your environment variables

Spring reads them from the OS environment, not from a `.env` file:

```bash
export ELASTICEMAIL_API_KEY=your_api_key
export EMAIL_FROM="Acme <hello@yourdomain.com>"
export CONTACT_EMAIL=team@yourdomain.com
export PUBLIC_URL=http://localhost:3000
```

The controllers pick them up with `@Value("${ELASTICEMAIL_API_KEY:}")` and friends, and the app
refuses to start when `ELASTICEMAIL_API_KEY` is empty. `PORT` changes the port (default 3000). Full
list in [docs/environment-variables.md](../docs/environment-variables.md).

## 5. Send an email

`ElasticEmailConfig` turns the key into one `ApiClient` bean:

```java
@org.springframework.context.annotation.Configuration
public class ElasticEmailConfig {

    @Value("${ELASTICEMAIL_API_KEY:}")
    private String apiKey;

    @Bean
    public ApiClient apiClient() {
        if (apiKey == null || apiKey.isEmpty()) {
            throw new IllegalStateException("ELASTICEMAIL_API_KEY environment variable is required");
        }
        ApiClient client = Configuration.getDefaultApiClient();
        ApiKeyAuth apikey = (ApiKeyAuth) client.getAuthentication("apikey");
        apikey.setApiKey(apiKey);
        return client;
    }
}
```

`EmailController` gets it through constructor injection and handles `POST /send`:

```java
@RestController
public class EmailController {

    private final EmailsApi emailsApi;

    @Value("${EMAIL_FROM:Acme <hello@yourdomain.com>}")
    private String from;

    public EmailController(ApiClient apiClient) {
        this.emailsApi = new EmailsApi(apiClient);
    }

    @PostMapping("/send")
    public ResponseEntity<Map<String, Object>> sendEmail(
            @RequestBody Map<String, String> body,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey) {
        String to = body.get("to");
        String subject = body.get("subject");
        String message = body.get("message");

        if (to == null || subject == null || message == null) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "Missing required fields: to, subject, message"));
        }

        // Forward the caller's Idempotency-Key so its retries can't send twice; otherwise use a new one.
        if (idempotencyKey == null || idempotencyKey.isEmpty()) {
            idempotencyKey = UUID.randomUUID().toString();
        }

        try {
            EmailSend result = emailsApi.emailsTransactionalPost(new EmailTransactionalMessageData()
                    .recipients(new TransactionalRecipient().to(List.of(to)))
                    .content(new EmailContent()
                            .from(from)
                            .subject(subject)
                            .body(List.of(new BodyPart().contentType(BodyContentType.HTML).content("<p>" + message + "</p>")))),
                    idempotencyKey);
            return ResponseEntity.ok(Map.of(
                    "success", true,
                    "transactionId", result.getTransactionID(),
                    "messageId", result.getMessageID()));
        } catch (ApiException e) {
            return Support.apiError(e);
        }
    }
}
```

`Support.apiError()` answers with the API's status code (500 when there is none) and the API's
response body under `error`. Models are fluent builders, and body content types are the
`BodyContentType` enum rather than strings.

## 6. Run it

```bash
mvn spring-boot:run
```

```bash
curl -X POST http://localhost:3000/send \
  -H "Content-Type: application/json" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Spring Boot!"}'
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
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Spring Boot!"}'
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

The webhook controllers read the raw body as `@RequestBody byte[]` and the request target from
`getRequestURI()` plus `getQueryString()`, because the signature covers both exactly as sent. To
create a signed webhook and get its secret, run
`mvn -q exec:java -Dexec.mainClass=com.elasticemail.examples.Webhooks` from
`java-elasticemail-examples/`. Elastic Email sends a test event when the webhook is saved, so the
URL must be publicly reachable at that point.

## Next steps

| Do this | Read |
|---|---|
| Understand transactional vs bulk | [Sending email](../docs/sending-email.md) |
| Retry without sending twice | [Retrying safely](../docs/sending-email.md#retrying-safely-idempotency-key) |
| React to opens, clicks and bounces | [Webhooks](../docs/webhooks.md) |
| Build a signup that confirms by email | [Double opt-in](../docs/double-opt-in.md) |
| Receive email, not just send it | [Inbound email](../docs/inbound-email.md) |
| Every class and route | [README.md](README.md) |

## AI assistant prompt

```
Add Elastic Email sending to a Spring Boot 3.4 application (Java 17+, Maven, spring-boot-starter-web).
Use the Maven dependency com.elasticemail:elasticemail, version 4.5.1 (the 4.5 line, from Maven Central).
Read ELASTICEMAIL_API_KEY and EMAIL_FROM from environment variables through @Value("${ELASTICEMAIL_API_KEY:}") and
@Value("${EMAIL_FROM}"); never hardcode keys or addresses. EMAIL_FROM must be an address on a domain verified in
Elastic Email.
In a @Configuration class, define an ApiClient @Bean: throw IllegalStateException when the key is empty, otherwise
take Configuration.getDefaultApiClient() and call ((ApiKeyAuth) client.getAuthentication("apikey")).setApiKey(apiKey).
Inject the ApiClient into each @RestController constructor and create new EmailsApi(apiClient) there.
GET /health returns {"status": "ok"}.
POST /send takes a JSON body { to, subject, message } as @RequestBody Map<String, String> and answers 400 with
{"error": "Missing required fields: to, subject, message"} when a field is missing.
Read the optional Idempotency-Key request header with @RequestHeader(value = "Idempotency-Key", required = false);
when it is null or empty, use UUID.randomUUID().toString().
Call emailsApi.emailsTransactionalPost(data, idempotencyKey), where data is new EmailTransactionalMessageData()
.recipients(new TransactionalRecipient().to(List.of(to))).content(new EmailContent().from(from).subject(subject)
.body(List.of(new BodyPart().contentType(BodyContentType.HTML).content("<p>" + HtmlUtils.htmlEscape(message) + "</p>"), new BodyPart().contentType(BodyContentType.PLAIN_TEXT).content(message)))).
On success return {"success": true, "transactionId": result.getTransactionID(), "messageId": result.getMessageID()}.
Catch com.elasticemail.client.ApiException and answer with e.getCode() as the status (500 when it is below 400) and
{"error": e.getResponseBody()}, falling back to e.getMessage() when the body is empty; API error bodies have the shape
{"Error": "message"}.
Map GET and POST /webhook to one handler that takes HttpServletRequest and @RequestBody(required = false) byte[] body.
When ELASTICEMAIL_WEBHOOK_SECRET is set, verify the X-ElasticEmail-Signature header: it holds comma-separated
v1=<hex> entries, each the lowercase hex HMAC-SHA256 (javax.crypto.Mac "HmacSHA256", key = the secret) of
timestamp + "\n" + METHOD + "\n" + target + "\n" + raw body, where timestamp is the X-ElasticEmail-Timestamp header and
target is request.getRequestURI() plus "?" + request.getQueryString() when there is a query string.
Reject timestamps more than 300 seconds from the current time, compare with MessageDigest.isEqual, and answer 401 with
{"error": "Invalid signature"} on failure.
When the secret is not set, compare the ?token= query parameter with ELASTICEMAIL_WEBHOOK_TOKEN using
MessageDigest.isEqual and answer 401 with {"error": "Invalid token"} on mismatch.
Then read the event from the JSON body (parsed with Jackson ObjectMapper) or from the query string, with lower-cased
field names. When status is empty, answer {"ok": true}; otherwise log status, to and transaction (strip \r and \n
first) and answer {"received": true, "status": status}.
```
