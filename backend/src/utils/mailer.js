/**
 * Email delivery helper supporting Google Apps Script webhook, SMTP (Nodemailer),
 * and non-production console previews when no provider is configured.
 */
import nodemailer from "nodemailer";
import env from "../config/env.js";

let transporter = null;

/** Email delivery timeouts (ms) so blocked outbound SMTP/webhooks fail fast instead of hanging. */
const SMTP_CONNECT_TIMEOUT_MS = 10000;
const SMTP_SOCKET_TIMEOUT_MS = 15000;
const WEBHOOK_TIMEOUT_MS = 15000;

/** Return true when either the Google Apps Script webhook or SMTP credentials are configured. */
export function isEmailConfigured() {
  return Boolean(env.googleEmailWebhookUrl || (env.smtpHost && env.smtpUser && env.smtpPass));
}

/** Lazily create and cache the Nodemailer SMTP transporter when credentials exist. */
function getTransporter() {
  if (transporter) return transporter;
  if (!env.smtpHost || !env.smtpUser || !env.smtpPass) {
    return null;
  }
  transporter = nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpPort === 465,
    connectionTimeout: SMTP_CONNECT_TIMEOUT_MS,
    greetingTimeout: SMTP_CONNECT_TIMEOUT_MS,
    socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    auth: {
      user: env.smtpUser,
      pass: env.smtpPass,
    },
  });
  return transporter;
}

/** Forward an email payload to the configured Google Apps Script Web App webhook. */
async function sendViaGoogleWebhook({ to, subject, text, html, meta = {} }) {
  const response = await fetch(env.googleEmailWebhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      to,
      subject,
      text,
      html: html || text,
      ...(env.googleEmailWebhookSecret ? { secret: env.googleEmailWebhookSecret } : {}),
      ...meta,
    }),
    signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
  });

  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  const rawBody = await response.text().catch(() => "");

  if (!response.ok) {
    throw new Error(`Google webhook responded with ${response.status}: ${rawBody.slice(0, 300)}`);
  }

  if (contentType.includes("text/html") || /accounts\.google\.com|<html/i.test(rawBody)) {
    throw new Error(
      "Google webhook returned an HTML page instead of JSON. Ensure the Apps Script Web App is deployed with 'Who has access: Anyone'."
    );
  }

  if (rawBody.trim()) {
    try {
      const parsed = JSON.parse(rawBody);
      if (parsed && (parsed.success === false || parsed.ok === false || parsed.error)) {
        throw new Error(parsed.error || parsed.message || "Google webhook reported failure.");
      }
    } catch (parseErr) {
      if (parseErr instanceof SyntaxError) {
        // Non-JSON plain-text success reply is allowed.
      } else {
        throw parseErr;
      }
    }
  }

  return { sent: true, provider: "google-webhook" };
}

/** Send an email via Google webhook first, falling back to SMTP or dev preview. */
export async function sendEmail({ to, subject, text, html, meta }) {
  if (!to) return { sent: false, reason: "missing-recipient" };

  let webhookError = "";
  if (env.googleEmailWebhookUrl) {
    try {
      return await sendViaGoogleWebhook({ to, subject, text, html, meta });
    } catch (error) {
      webhookError = error?.name === "TimeoutError" ? "google-webhook-timeout" : error.message;
      console.error(`Google webhook email failed for ${to}: ${webhookError}`);
    }
  }

  const client = getTransporter();
  if (!client) {
    if (webhookError) {
      return { sent: false, provider: "google-webhook", reason: webhookError };
    }
    if (env.nodeEnv !== "production") {
      console.log(`[Email Preview] To: ${to} | Subject: ${subject} | ${text}`);
    }
    return { sent: false, reason: "email-provider-not-configured" };
  }

  try {
    await client.sendMail({
      from: env.smtpFrom,
      to,
      subject,
      text,
      html,
    });
    return { sent: true, provider: "smtp" };
  } catch (error) {
    const code = error?.code || "";
    const hint =
      code === "ETIMEDOUT" || code === "ESOCKET" || code === "ECONNECTION" || code === "ECONNREFUSED"
        ? " (Cloud hosts like Render/Railway often block outbound SMTP ports 25/465/587; use GOOGLE_EMAIL_WEBHOOK_URL over HTTPS instead.)"
        : "";
    console.error(`Email delivery failed to ${to}: ${error.message}${hint}`);
    return { sent: false, provider: "smtp", reason: code ? `${code}: ${error.message}` : error.message };
  }
}

/** Wrapper for transactional order and payment notification emails. */
export async function sendOrderNotificationEmail(payload) {
  return sendEmail(payload);
}
