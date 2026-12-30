/**
 * Centralized environment configuration loader for server, database, auth, payments, and email.
 */
import dotenv from "dotenv";
import { randomBytes } from "node:crypto";

dotenv.config();

const nodeEnv = process.env.NODE_ENV || "development";
const rawSameSite = process.env.COOKIE_SAME_SITE?.trim().toLowerCase() || "";
const cookieSameSite = ["lax", "strict", "none"].includes(rawSameSite)
  ? rawSameSite
  : nodeEnv === "production"
    ? "none"
    : "lax";
const rawCookieSecure = process.env.COOKIE_SECURE?.trim().toLowerCase();
const cookieSecure =
  cookieSameSite === "none"
    ? true
    : rawCookieSecure === "true"
      ? true
      : rawCookieSecure === "false"
        ? false
        : nodeEnv === "production";

// Warn in development when JWT_SECRET is omitted so ephemeral sessions are understood
const jwtSecretFromEnv = process.env.JWT_SECRET?.trim() || "";
if (!jwtSecretFromEnv && nodeEnv === "development") {
  console.warn("[BookNest] JWT_SECRET is missing in backend/.env — using an ephemeral dev secret (sessions will reset on restart).");
}

const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv,
  mongoUri: process.env.MONGO_URI || "mongodb://127.0.0.1:27017/booknest",
  clientUrl: process.env.CLIENT_URL || "http://localhost:5173",
  jwtSecret: jwtSecretFromEnv || (nodeEnv === "development" ? randomBytes(32).toString("hex") : ""),
  authCookieName: "booknest_session",
  refreshCookieName: "booknest_refresh",
  cookieSameSite,
  cookieSecure,
  accessTokenTtl: process.env.ACCESS_TOKEN_TTL?.trim() || "1h",
  refreshTokenTtl: process.env.REFRESH_TOKEN_TTL?.trim() || "7d",
  razorpayKeyId: process.env.RAZORPAY_KEY_ID?.trim() || "",
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET?.trim() || "",
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || "",
  stripePublishableKey: process.env.STRIPE_PUBLISHABLE_KEY?.trim() || "",
  stripeSecretKey: process.env.STRIPE_SECRET_KEY?.trim() || "",
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET?.trim() || "",
  smtpHost: process.env.SMTP_HOST?.trim() || "",
  smtpPort: Number(process.env.SMTP_PORT) || 587,
  smtpUser: process.env.SMTP_USER?.trim() || "",
  smtpPass: process.env.SMTP_PASS?.trim() || "",
  smtpFrom: process.env.SMTP_FROM?.trim() || "BookNest <no-reply@booknest.local>",
  googleEmailWebhookUrl: process.env.GOOGLE_EMAIL_WEBHOOK_URL?.trim() || "",
  googleEmailWebhookSecret: process.env.GOOGLE_EMAIL_WEBHOOK_SECRET?.trim() || "",
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID?.trim() || "",
};

export default env;

