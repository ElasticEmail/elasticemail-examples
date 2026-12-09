import { createHash } from "node:crypto";
import { Configuration, EmailsApi } from "@elasticemail/elasticemail-client-ts-axios";

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env and fill it in.`);
  return value;
}

let emailsApi: EmailsApi | undefined;

/** One transactional send: HTML + plain text, From = EMAIL_FROM. */
export async function sendEmail(message: EmailMessage, idempotencyKey: string) {
  emailsApi ??= new EmailsApi(new Configuration({ apiKey: requireEnv("ELASTICEMAIL_API_KEY") }));

  const { data } = await emailsApi.emailsTransactionalPost(
    {
      Recipients: { To: [message.to] },
      Content: {
        From: requireEnv("EMAIL_FROM"),
        Subject: message.subject,
        Body: [
          { ContentType: "HTML", Content: message.html },
          { ContentType: "PlainText", Content: message.text },
        ],
      },
    },
    idempotencyKey,
  );
  return { transactionId: data.TransactionID, messageId: data.MessageID };
}

/**
 * Better Auth asks you not to await the send: a response that takes longer when the
 * address exists tells an attacker which accounts exist. So start the send, return at
 * once, and log the result. On serverless platforms, hand the promise to waitUntil()
 * so the runtime does not stop before the send finishes.
 *
 * The Idempotency-Key is built from Better Auth's one-time token (hashed, so the token
 * itself never appears in a header or a log): one key per email, the same on any retry.
 */
export function sendInBackground(kind: string, message: EmailMessage, token: string): Promise<void> {
  const key = `${kind}-${createHash("sha256").update(token).digest("hex").slice(0, 32)}`;
  return sendEmail(message, key).then(
    ({ transactionId }) => console.log(`${kind}: sent to ${message.to} - TransactionID ${transactionId}`),
    (err: { response?: { status?: number; data?: { Error?: string } }; message?: string }) =>
      console.error(
        `${kind}: send to ${message.to} failed (${err.response?.status ?? "no response"}: ${err.response?.data?.Error ?? err.message})`,
      ),
  );
}

/** Escape text for HTML. Braces too: Elastic Email reads {...} in content as template syntax. */
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/{/g, "&#123;")
    .replace(/}/g, "&#125;");
}

/** Plain-text bodies cannot escape braces, so drop them. */
export function plainText(s: string): string {
  return s.replace(/[{}]/g, "");
}

/** A short email with one button-style link, as HTML and plain text. */
export function linkEmail(to: string, subject: string, intro: string, linkText: string, url: string, outro: string): EmailMessage {
  return {
    to,
    subject,
    html: `<p>${escapeHtml(intro)}</p>
<p><a href="${escapeHtml(url)}" style="display:inline-block;padding:10px 16px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:6px">${escapeHtml(linkText)}</a></p>
<p>${escapeHtml(outro)}</p>`,
    text: plainText(`${intro}\n\n${linkText}: ${url}\n\n${outro}`),
  };
}
