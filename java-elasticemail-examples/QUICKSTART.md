# Send your first email with Java

Five minutes from a clean clone to a delivered email, using the Elastic Email Java SDK. Works plain,
with Javalin or with Spring Boot.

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

The SDK is on Maven Central, and the `pom.xml` already has it:

```xml
<dependency>
  <groupId>com.elasticemail</groupId>
  <artifactId>elasticemail</artifactId>
  <version>4.5.1</version>
</dependency>
```

```bash
git clone https://github.com/ElasticEmail/elasticemail-examples.git
cd elasticemail-examples/java-elasticemail-examples

mvn compile          # first build pulls the SDK from Maven Central
cp .env.example .env
```

## 4. Set your environment variables

Edit `.env`:

```env
ELASTICEMAIL_API_KEY=your_api_key
EMAIL_FROM=Acme <hello@yourdomain.com>
EMAIL_TO=you@yourdomain.com
```

The standalone examples read it through `dotenv-java`. The Spring Boot app expects real environment
variables instead - `export ELASTICEMAIL_API_KEY=...` before `mvn spring-boot:run`. Full list in
[docs/environment-variables.md](../docs/environment-variables.md).

## 5. Send an email

```java
import com.elasticemail.api.EmailsApi;
import com.elasticemail.client.ApiClient;
import com.elasticemail.client.ApiException;
import com.elasticemail.client.Configuration;
import com.elasticemail.client.auth.ApiKeyAuth;
import com.elasticemail.model.*;

import java.util.List;

public class Send {
    public static void main(String[] args) {
        ApiClient client = Configuration.getDefaultApiClient();
        ((ApiKeyAuth) client.getAuthentication("apikey")).setApiKey(System.getenv("ELASTICEMAIL_API_KEY"));

        EmailTransactionalMessageData data = new EmailTransactionalMessageData()
                .recipients(new TransactionalRecipient().to(List.of(System.getenv("EMAIL_TO"))))
                .content(new EmailContent()
                        .from(System.getenv("EMAIL_FROM"))
                        .subject("Hello from Elastic Email!")
                        .body(List.of(
                                new BodyPart().contentType(BodyContentType.HTML).content("<h1>Welcome!</h1>"),
                                new BodyPart().contentType(BodyContentType.PLAIN_TEXT).content("Welcome!"))));

        try {
            EmailSend result = new EmailsApi(client).emailsTransactionalPost(data);
            System.out.println("Transaction ID: " + result.getTransactionID());
        } catch (ApiException e) {
            System.err.println(e.getCode() + " " + e.getResponseBody());   // {"Error": "..."}
        }
    }
}
```

Models are fluent builders, and body content types are the `BodyContentType` enum rather than
strings.

Run the version in this repository:

```bash
mvn -q exec:java -Dexec.mainClass=com.elasticemail.examples.BasicSend
```

`Ee.java` holds the shared setup: `client()`, `from()`, `to()` and `printApiError()`.

## 6. Or run a web app

```bash
# Javalin - compiled together with the examples
mvn -q exec:java -Dexec.mainClass=com.elasticemail.javalin.App

# Spring Boot
cd spring_boot_app
export ELASTICEMAIL_API_KEY=your_api_key
mvn spring-boot:run
```

Both listen on 3000 and expose the same routes:

```bash
curl -X POST http://localhost:3000/send \
  -H "Content-Type: application/json" \
  -d '{"to":"you@yourdomain.com","subject":"Hello","message":"Hi from Java!"}'
```

```json
{ "success": true, "transactionId": "...", "messageId": "..." }
```

## AI assistant prompt

```
Write a Javalin 6 server in Java 17 (Maven) that sends email with Elastic Email.
Use the Maven dependency com.elasticemail:elasticemail:4.5.1 and io.github.cdimascio:dotenv-java:3.1.0. Read
ELASTICEMAIL_API_KEY and EMAIL_FROM with dotenv.get, which also sees real environment variables; never hardcode keys.
ApiClient client = Configuration.getDefaultApiClient(); ((ApiKeyAuth) client.getAuthentication("apikey")).setApiKey(key);
then new EmailsApi(client) (packages com.elasticemail.api, com.elasticemail.client, com.elasticemail.model).
app.get("/health") returns {"status":"ok"}; app.post("/send") takes { to, subject, message } (400 if one is
missing) and calls emailsApi.emailsTransactionalPost(new EmailTransactionalMessageData()
.recipients(new TransactionalRecipient().to(List.of(to))).content(new EmailContent().from(from).subject(subject)
.body(List.of(new BodyPart().contentType(BodyContentType.HTML).content(html),
new BodyPart().contentType(BodyContentType.PLAIN_TEXT).content(text)))), idempotencyKey).
The From address must be a sender verified in Elastic Email.
Forward an incoming Idempotency-Key header as the second argument (UUID.randomUUID().toString() if absent).
Return ctx.json(Map.of("success", true, "transactionId", result.getTransactionID(), "messageId",
result.getMessageID())), or on ApiException {"error": ...} with status e.getCode() (the Error field of e.getResponseBody()).
app.get and app.post("/webhook") verify the Elastic Email signature when ELASTICEMAIL_WEBHOOK_SECRET is set:
X-ElasticEmail-Signature holds comma-separated v1=<hex> entries, each the lowercase hex HmacSHA256 (javax.crypto.Mac,
key = the secret) of timestamp + "\n" + METHOD + "\n" + getRequestURI() (+ "?" + getQueryString() if any) + "\n" +
ctx.bodyAsBytes(); reject timestamps more than 300 s off, compare with MessageDigest.isEqual, answer 401 on failure.
Without the secret it checks ?token= against ELASTICEMAIL_WEBHOOK_TOKEN with MessageDigest.isEqual.
```

## Next steps

```bash
mvn -q exec:java -Dexec.mainClass=com.elasticemail.examples.BatchSend
mvn -q exec:java -Dexec.mainClass=com.elasticemail.examples.WithAttachments
mvn -q exec:java -Dexec.mainClass=com.elasticemail.examples.WithTemplate
mvn -q exec:java -Dexec.mainClass=com.elasticemail.examples.Webhooks
```

Arguments go through `-Dexec.args="..."`:

```bash
mvn -q exec:java -Dexec.mainClass=com.elasticemail.examples.EmailStatus -Dexec.args="<transactionId>"
```

| Do this | Read |
|---|---|
| Understand transactional vs bulk | [Sending email](../docs/sending-email.md) |
| Attach files or embed images | [Attachments](../docs/attachments.md) |
| React to opens, clicks and bounces | [Webhooks](../docs/webhooks.md) |
| Receive email, not just send it | [Inbound email](../docs/inbound-email.md) |
| Every class and route | [README.md](README.md) |
