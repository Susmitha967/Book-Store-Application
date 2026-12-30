/**
 * Server-side session lifecycle helpers: device labeling, session creation, HTTP-only cookie
 * management, and single/bulk session revocation.
 */
import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import env from "../config/env.js";
import Session from "../models/Session.js";

export const SESSION_SHORT_MS = 24 * 60 * 60 * 1000;
export const SESSION_LONG_MS = 30 * 24 * 60 * 60 * 1000;
export const LAST_ACTIVE_THROTTLE_MS = 5 * 60 * 1000;

/** Hash a JWT session identifier (jti) before persisting or querying MongoDB. */
export function hashSessionId(jti) {
  return createHash("sha256").update(String(jti)).digest("hex");
}

/** Extract the client IP address from proxy headers or socket metadata. */
export function getClientIp(req) {
  const forwarded = req.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim().slice(0, 64);
  }
  const raw = req.ip || req.socket?.remoteAddress || "";
  return String(raw).replace(/^::ffff:/, "").slice(0, 64);
}

/** Parse a User-Agent string into a concise "Browser on OS" label. */
export function parseDeviceLabel(userAgent = "") {
  const ua = String(userAgent);
  if (!ua) return "Web browser";

  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";
  else if (/node|undici|curl|Postman/i.test(ua)) browser = "API client";

  let os = "";
  if (/Windows/i.test(ua)) os = "Windows";
  else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  return os ? `${browser} on ${os}` : browser;
}

/** Build consistent cookie attributes for both setting and clearing session cookies. */
export function getSessionCookieOptions({ remember = false } = {}) {
  const sameSite = env.cookieSameSite;
  const secure = sameSite === "none" ? true : env.cookieSecure;
  return {
    httpOnly: true,
    secure,
    sameSite,
    ...(remember ? { maxAge: SESSION_LONG_MS } : {}),
    path: "/",
  };
}

/** Clear the primary HTTP-only session cookie on sign-out or invalidation. */
export function clearSessionCookie(res) {
  res.clearCookie(env.authCookieName, getSessionCookieOptions());
}

/** Create a persisted Session record and attach its signed JWT cookie to the response. */
export async function createSessionAndSetCookie(req, res, user, { remember = false } = {}) {
  const jti = randomBytes(24).toString("hex");
  const ttlMs = remember ? SESSION_LONG_MS : SESSION_SHORT_MS;
  const expiresAt = new Date(Date.now() + ttlMs);
  const userAgent = String(req.headers?.["user-agent"] || "").slice(0, 400);

  const session = await Session.create({
    user: user._id,
    tokenHash: hashSessionId(jti),
    device: parseDeviceLabel(userAgent),
    userAgent,
    ipAddress: getClientIp(req),
    remember: Boolean(remember),
    lastActiveAt: new Date(),
    expiresAt,
  });

  const token = jwt.sign(
    { sub: user._id.toString(), jti },
    env.jwtSecret,
    { expiresIn: remember ? "30d" : "1d" }
  );

  res.cookie(env.authCookieName, token, getSessionCookieOptions({ remember }));

  return session;
}

/** Serialize a Session document for the active-sessions UI. */
export function formatSession(session, currentSessionId) {
  return {
    id: session._id.toString(),
    device: session.device || "Web browser",
    ipAddress: session.ipAddress || "",
    remember: Boolean(session.remember),
    createdAt: session.createdAt,
    lastActiveAt: session.lastActiveAt || session.createdAt,
    expiresAt: session.expiresAt,
    isCurrent: currentSessionId ? session._id.toString() === currentSessionId : false,
  };
}

/** Revoke the session corresponding to the incoming request cookie, if valid. */
export async function revokeCurrentSession(req) {
  const token = req.cookies?.[env.authCookieName];
  if (!token) return;
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    if (typeof payload === "object" && typeof payload.jti === "string") {
      await Session.updateOne(
        { tokenHash: hashSessionId(payload.jti), revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
    }
  } catch {
    // Token already expired or invalid; cookie clearing is sufficient.
  }
}

/** Revoke all active sessions for a user, optionally preserving the current session. */
export async function revokeAllUserSessions(userId, { exceptSessionId = null } = {}) {
  const filter = { user: userId, revokedAt: null };
  if (exceptSessionId) {
    filter._id = { $ne: exceptSessionId };
  }
  const result = await Session.updateMany(filter, { $set: { revokedAt: new Date() } });
  return result.modifiedCount || 0;
}
