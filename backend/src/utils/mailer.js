/**
 * Email delivery helper supporting Google Apps Script webhook, SMTP (Nodemailer),
 * and non-production console previews when no provider is configured.
 */
import nodemailer from "nodemailer";
import env from "../config/env.js";

let transporter = null;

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
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Google webhook responded with ${response.status}: ${body}`);
  }

  return { sent: true, provider: "google-webhook" };
}

/** Send an email via Google webhook first, falling back to SMTP or dev preview. */
export async function sendEmail({ to, subject, text, html, meta }) {
  if (!to) return { sent: false, reason: "missing-recipient" };

  if (env.googleEmailWebhookUrl) {
    try {
      return await sendViaGoogleWebhook({ to, subject, text, html, meta });
    } catch (error) {
      console.error(`Google webhook email failed for ${to}: ${error.message}`);
      return { sent: false, provider: "google-webhook", reason: error.message };
    }
  }

  const client = getTransporter();
  if (!client) {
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
    console.error(`Email delivery failed to ${to}: ${error.message}`);
    return { sent: false, provider: "smtp", reason: error.message };
  }
}

/** Wrapper for transactional order and payment notification emails. */
export async function sendOrderNotificationEmail(payload) {
  return sendEmail(payload);
}
