import "dotenv/config";
import express from "express";
import Stripe from "stripe";
import { classifyError, escapeHtml, plainText, sendEmail, type EmailMessage } from "./email.js";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env and fill it in.`);
  return value;
}

const stripe = new Stripe(requireEnv("STRIPE_SECRET_KEY"));
const webhookSecret = requireEnv("STRIPE_WEBHOOK_SECRET");

// Stripe amounts are in the currency's smallest unit: cents for USD, yen for JPY.
// Lists from https://docs.stripe.com/currencies. Every other currency, including ISK, HUF
// and UGX (shown without decimals, but sent by Stripe as two-decimal amounts), has two.
const ZERO_DECIMAL = new Set(["bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg", "rwf", "vnd", "vuv", "xaf", "xof", "xpf"]);
const THREE_DECIMAL = new Set(["bhd", "jod", "kwd", "omr", "tnd"]);

function formatAmount(amount: number | null, currency: string | null): string {
  if (amount === null || !currency) return "";
  const c = currency.toLowerCase();
  const digits = ZERO_DECIMAL.has(c) ? 0 : THREE_DECIMAL.has(c) ? 3 : 2;
  return new Intl.NumberFormat("en", { style: "currency", currency: c.toUpperCase() }).format(amount / 10 ** digits);
}

function receiptEmail(session: Stripe.Checkout.Session, to: string): EmailMessage {
  const total = formatAmount(session.amount_total, session.currency);
  const name = session.customer_details?.name ?? "";
  const greeting = name ? `Hi ${name},` : "Hi,";
  return {
    to,
    subject: `Payment received${total ? `: ${total}` : ""}`,
    html: `<p>${escapeHtml(greeting)}</p>
<p>Thanks for your order. We received your payment${total ? ` of <strong>${escapeHtml(total)}</strong>` : ""}.</p>
<p>Order reference: ${escapeHtml(session.id)}</p>`,
    text: plainText(`${greeting}

Thanks for your order. We received your payment${total ? ` of ${total}` : ""}.

Order reference: ${session.id}`),
  };
}

function paymentFailedEmail(invoice: Stripe.Invoice, to: string): EmailMessage {
  const due = formatAmount(invoice.amount_due, invoice.currency);
  const link = invoice.hosted_invoice_url;
  return {
    to,
    subject: "Your payment didn't go through",
    html: `<p>Hi,</p>
<p>We couldn't take the payment${due ? ` of <strong>${escapeHtml(due)}</strong>` : ""} for invoice ${escapeHtml(invoice.number ?? invoice.id ?? "")}.</p>
${link ? `<p><a href="${escapeHtml(link)}">Update your payment details and pay the invoice</a></p>` : ""}`,
    text: plainText(`Hi,

We couldn't take the payment${due ? ` of ${due}` : ""} for invoice ${invoice.number ?? invoice.id ?? ""}.
${link ? `\nUpdate your payment details and pay the invoice: ${link}\n` : ""}`),
  };
}

/** The email to send for this event, or null when the event needs none. */
function emailFor(event: Stripe.Event): EmailMessage | null {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object;
      // Delayed payment methods (bank debits) complete the session before the money arrives.
      // Their receipt goes out on checkout.session.async_payment_succeeded instead.
      if (session.payment_status === "unpaid") return null;
      const to = session.customer_details?.email ?? session.customer_email;
      return to ? receiptEmail(session, to) : null;
    }
    case "invoice.payment_failed": {
      const invoice = event.data.object;
      return invoice.customer_email ? paymentFailedEmail(invoice, invoice.customer_email) : null;
    }
    default:
      return null;
  }
}

const app = express();

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// express.raw keeps the body as the exact bytes Stripe signed. A JSON body parser would
// re-serialize it and the signature check would fail.
app.post("/webhook", express.raw({ type: "application/json" }), async (req, res) => {
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"] ?? "", webhookSecret);
  } catch (err) {
    console.warn(`Rejected webhook: ${(err as Error).message}`);
    res.status(400).json({ error: "Invalid signature" });
    return;
  }

  const message = emailFor(event);
  if (!message) {
    res.json({ received: true });
    return;
  }

  try {
    // One key per Stripe event: every redelivery of this event reuses it.
    const result = await sendEmail(message, `stripe-${event.id}`);
    console.log(
      result.replayed
        ? `${event.type} ${event.id}: already sent by an earlier delivery - TransactionID ${result.transactionId}`
        : `${event.type} ${event.id}: sent to ${message.to} - TransactionID ${result.transactionId}, MessageID ${result.messageId}`,
    );
    res.json({ received: true });
  } catch (err) {
    const { retryable, status, message: error } = classifyError(err);
    console.error(`${event.type} ${event.id}: send failed (${status ?? "no response"}: ${error})${retryable ? " - Stripe will retry" : ""}`);
    // 5xx: Stripe delivers the event again later. 2xx: a retry cannot fix this, so stop here.
    res.status(retryable ? 500 : 200).json(retryable ? { error } : { received: true, error });
  }
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`Stripe webhook endpoint on http://localhost:${port}/webhook`);
});
