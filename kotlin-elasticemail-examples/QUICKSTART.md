# Send your first email with Kotlin

Five minutes from a clean clone to a delivered email, calling the Elastic Email Java SDK from Kotlin
on the JVM. Works as a plain `main` function or behind a Ktor 3 server.

## Prerequisites

- Java 17+ and Maven 3.8+ (Maven downloads the Kotlin compiler, so there is nothing else to install)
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

Kotlin uses the Java SDK, which is on Maven Central. The `pom.xml` already has it, next to the
`kotlin-maven-plugin`:

```xml
<dependency>
  <groupId>com.elasticemail</groupId>
  <artifactId>elasticemail</artifactId>
  <version>4.5.0</version>
</dependency>
```

```bash
git clone https://github.com/ElasticEmail/elasticemail-examples.git
cd elasticemail-examples/kotlin-elasticemail-examples

mvn compile          # first build pulls the SDK and the Kotlin compiler from Maven Central
cp .env.example .env
```

## 4. Set your environment variables

Edit `.env`:

```env
ELASTICEMAIL_API_KEY=your_api_key
EMAIL_FROM=Acme <hello@yourdomain.com>
EMAIL_TO=you@yourdomain.com
```

The examples and the Ktor app read it through `dotenv-java`, and real environment variables work
too. Full list in [docs/environment-variables.md](../docs/environment-variables.md).

## 5. Send an email

```kotlin
import com.elasticemail.api.EmailsApi
import com.elasticemail.client.ApiException
import com.elasticemail.client.Configuration
import com.elasticemail.client.auth.ApiKeyAuth
import com.elasticemail.model.*

fun main() {
    val client = Configuration.getDefaultApiClient()
    (client.getAuthentication("apikey") as ApiKeyAuth).apiKey = System.getenv("ELASTICEMAIL_API_KEY")

    val data = EmailTransactionalMessageData()
        .recipients(TransactionalRecipient().to(listOf(System.getenv("EMAIL_TO"))))
        .content(
            EmailContent()
                .from(System.getenv("EMAIL_FROM"))
                .subject("Hello from Elastic Email!")
                .body(listOf(
                    BodyPart().contentType(BodyContentType.HTML).content("<h1>Welcome!</h1>"),
                    BodyPart().contentType(BodyContentType.PLAIN_TEXT).content("Welcome!"),
                )),
        )

    try {
        val result = EmailsApi(client).emailsTransactionalPost(data)
        println("Transaction ID: ${result.transactionID}")
    } catch (e: ApiException) {
        System.err.println("${e.code} ${e.responseBody}")   // {"Error": "..."}
    }
}
```

The SDK models are Java fluent builders, and Kotlin reads their getters as properties
(`result.transactionID`). Body content types are the `BodyContentType` enum rather than strings.

Run the version in this repository. A top-level `main` in `BasicSend.kt` compiles to the class
`BasicSendKt`:

```bash
mvn -q compile exec:java -Dexec.mainClass=com.elasticemail.examples.BasicSendKt
```

`Ee.kt` holds the shared setup: `client()`, `from()`, `to()`, `printApiError()` and `fail()`.

## 6. Or run the Ktor app

```bash
mvn -q compile exec:java -Dexec.mainClass=com.elasticemail.ktor.AppKt
```

It listens on 3000 (set `PORT` to change it) and exposes the same routes as every other stack:

```bash
curl -X POST http://localhost:3000/send \
  -H "Content-Type: application/json" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Kotlin!"}'
```

```json
{ "success": true, "transactionId": "...", "messageId": "..." }
```

## AI assistant prompt

```
Write a Ktor 3 server in Kotlin (Maven, embeddedServer(Netty)) that sends email with Elastic Email.
Use the Java SDK, Maven dependency com.elasticemail:elasticemail:4.5.0, plus io.github.cdimascio:dotenv-java:3.1.0.
Read ELASTICEMAIL_API_KEY and EMAIL_FROM with dotenv.get, which also sees real environment variables;
never hardcode keys. val client = Configuration.getDefaultApiClient(); (client.getAuthentication("apikey") as ApiKeyAuth)
.apiKey = key; then EmailsApi(client) (packages com.elasticemail.api, com.elasticemail.client, com.elasticemail.model).
get("/health") returns {"status":"ok"}; post("/send") takes { to, subject, message } (400 if one is missing) and
calls emailsApi.emailsTransactionalPost(EmailTransactionalMessageData()
.recipients(TransactionalRecipient().to(listOf(to))).content(EmailContent().from(from).subject(subject)
.body(listOf(BodyPart().contentType(BodyContentType.HTML).content(html),
BodyPart().contentType(BodyContentType.PLAIN_TEXT).content(text)))), idempotencyKey).
The From address must be a sender verified in Elastic Email.
Forward an incoming Idempotency-Key header as the second argument (UUID.randomUUID().toString() if absent).
Respond with mapOf("success" to true, "transactionId" to result.transactionID, "messageId" to result.messageID),
or on ApiException {"error": ...} with status e.code (the Error field parsed from e.responseBody).
route("/webhook") for GET and POST verifies the Elastic Email signature when ELASTICEMAIL_WEBHOOK_SECRET is set:
X-ElasticEmail-Signature holds comma-separated v1=<hex> entries, each the lowercase hex HmacSHA256 (javax.crypto.Mac,
key = the secret) of timestamp + "\n" + METHOD + "\n" + call.request.uri + "\n" + call.receive<ByteArray>();
reject timestamps more than 300 s off, compare with MessageDigest.isEqual, answer 401 on failure. Without the
secret it checks ?token= against ELASTICEMAIL_WEBHOOK_TOKEN with MessageDigest.isEqual.
```

## Next steps

```bash
mvn -q compile exec:java -Dexec.mainClass=com.elasticemail.examples.BatchSendKt
mvn -q compile exec:java -Dexec.mainClass=com.elasticemail.examples.WithAttachmentsKt
mvn -q compile exec:java -Dexec.mainClass=com.elasticemail.examples.WithTemplateKt
mvn -q compile exec:java -Dexec.mainClass=com.elasticemail.examples.WebhooksKt
```

Arguments go through `-Dexec.args="..."`:

```bash
mvn -q compile exec:java -Dexec.mainClass=com.elasticemail.examples.EmailStatusKt -Dexec.args="<transactionId>"
```

| Do this | Read |
|---|---|
| Understand transactional vs bulk | [Sending email](../docs/sending-email.md) |
| Attach files or embed images | [Attachments](../docs/attachments.md) |
| React to opens, clicks and bounces | [Webhooks](../docs/webhooks.md) |
| Receive email, not just send it | [Inbound email](../docs/inbound-email.md) |
| Every example and route | [README.md](README.md) |
