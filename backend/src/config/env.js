import dotenv from "dotenv";
import { randomBytes } from "node:crypto";

dotenv.config();

const nodeEnv = process.env.NODE_ENV || "development";

const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv,
  mongoUri: process.env.MONGO_URI || "mongodb://127.0.0.1:27017/booknest",
  clientUrl: process.env.CLIENT_URL || "http://localhost:5173",
  jwtSecret: process.env.JWT_SECRET?.trim() || (nodeEnv === "development" ? randomBytes(32).toString("hex") : ""),
  authCookieName: "booknest_session",
};

export default env;

