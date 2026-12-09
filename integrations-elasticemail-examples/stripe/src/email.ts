import { Configuration, EmailsApi } from "@elasticemail/elasticemail-client-ts-axios";

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

export interface SendResult {
  transactionId?: string;
  messageId?: string;
  /** true when an earlier delivery of the same Stripe event already sent it: nothing was sent this time. */
  replayed: boolean;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env and fill it in.`);
  return value;
}

let emailsApi: EmailsApi | undefined;

/**
 * One transactional send: HTML + plain text, From = EMAIL_FROM.
 *
 * Stripe delivers an event again when your endpoint does not answer 2xx in time, so the
 * same event can reach this function more than once. Passing the Stripe event id as the
 * Idempotency-Key means the second delivery gets the first send's stored response
 * instead of a second email. The message is built only from the event, so every
 * delivery sends the same bytes; a key reused with a different body is a 422.
 */
export async function sendEmail(message: EmailMessage, idempotencyKey: string): Promise<SendResult> {
  emailsApi ??= new EmailsApi(new Configuration({ apiKey: requireEnv("ELASTICEMAIL_API_KEY") }));

  const { data, headers } = await emailsApi.emailsTransactionalPost(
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

  return {
    transactionId: data.TransactionID,
    messageId: data.MessageID,
    replayed: headers["idempotency-replayed"] === "true",
  };
}

/**
 * Retryable: no response (timeout, connection reset), 409 (an earlier delivery with this
 * key is still in progress), 429 and 5xx. Answer Stripe with a 5xx and it delivers the
 * event again later, with the same event id and so the same Idempotency-Key.
 *
 * Permanent: any other 4xx (bad key, unverified sender, suppressed recipient, 422 for a
 * key reused with a different body) and errors that did not come from axios. Stripe
 * retrying the event will not fix them, so log and answer 2xx.
 */
export function classifyError(err: unknown): { retryable: boolean; status?: number; message: string } {
  const e = err as { isAxiosError?: boolean; response?: { status?: number; data?: { Error?: string } }; message?: string };
  const status = e.response?.status;
  const message = e.response?.data?.Error ?? e.message ?? "Unknown error";

  if (!e.isAxiosError) return { retryable: false, message };
  if (status === undefined) return { retryable: true, message };
  return { retryable: status === 409 || status === 429 || status >= 500, status, message };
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
