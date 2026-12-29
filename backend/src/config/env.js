import dotenv from "dotenv";
import { randomBytes } from "node:crypto";

dotenv.config();

const nodeEnv = process.env.NODE_ENV || "development";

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
  razorpayKeyId: process.env.RAZORPAY_KEY_ID?.trim() || "",
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET?.trim() || "",
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || "",
  stripePublishableKey: process.env.STRIPE_PUBLISHABLE_KEY?.trim() || "",
  stripeSecretKey: process.env.STRIPE_SECRET_KEY?.trim() || "",
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET?.trim() || "",
};

export default env;

