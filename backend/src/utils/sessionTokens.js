/**
 * Alternative rotating access/refresh token helper (short-lived access JWT + rotating refresh JWT).
 */
import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import env from "../config/env.js";
import User from "../models/User.js";

const ACCESS_MAX_AGE_MS = 60 * 60 * 1000;
const REFRESH_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const REMEMBER_REFRESH_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ACTIVE_SESSIONS = 5;

/** Hash a refresh token with SHA-256 before storing or matching against User.sessions. */
export function hashSessionToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function cookieOptions(maxAge) {
  const sameSite = env.cookieSameSite;
  const secure = sameSite === "none" ? true : env.cookieSecure;
  return {
    httpOnly: true,
    secure,
    sameSite,
    ...(maxAge ? { maxAge } : {}),
    path: "/",
  };
}

/** Clear both access and refresh HTTP-only cookies. */
export function clearSessionCookies(res) {
  const opts = cookieOptions();
  res.clearCookie(env.authCookieName, opts);
  res.clearCookie(env.refreshCookieName, opts);
}

/** Issue new access and refresh JWT cookies and record the hashed refresh token on User. */
export async function issueSessionTokens(res, user, { remember = false, replaceTokenHash = null } = {}) {
  const userId = user._id.toString();
  const jti = randomBytes(24).toString("hex");
  const refreshTtl = remember ? "30d" : env.refreshTokenTtl;
  const refreshMaxAge = remember ? REMEMBER_REFRESH_MAX_AGE_MS : REFRESH_MAX_AGE_MS;

  const accessToken = jwt.sign(
    { sub: userId, type: "access" },
    env.jwtSecret,
    { expiresIn: env.accessTokenTtl }
  );

  const refreshToken = jwt.sign(
    { sub: userId, jti, type: "refresh" },
    env.jwtSecret,
    { expiresIn: refreshTtl }
  );

  const now = new Date();
  const newSession = {
    tokenHash: hashSessionToken(refreshToken),
    remember,
    expiresAt: new Date(Date.now() + refreshMaxAge),
    createdAt: now,
  };

  const doc = await User.findById(userId).select("+sessions");
  if (doc) {
    const activeSessions = (doc.sessions || []).filter(
      (s) => s.expiresAt > now && s.tokenHash !== replaceTokenHash
    );
    activeSessions.push(newSession);
    doc.sessions = activeSessions.slice(-MAX_ACTIVE_SESSIONS);
    await doc.save();
  }

  res.cookie(env.authCookieName, accessToken, cookieOptions(ACCESS_MAX_AGE_MS));
  res.cookie(env.refreshCookieName, refreshToken, cookieOptions(refreshMaxAge));
}

/** Verify the refresh cookie, rotate its hash, and issue a fresh token pair. */
export async function rotateRefreshSession(req, res) {
  const refreshToken = req.cookies?.[env.refreshCookieName];
  if (!refreshToken || typeof refreshToken !== "string") {
    return null;
  }

  let payload;
  try {
    payload = jwt.verify(refreshToken, env.jwtSecret);
  } catch {
    return null;
  }

  if (typeof payload !== "object" || payload.type !== "refresh" || typeof payload.sub !== "string") {
    return null;
  }

  const tokenHash = hashSessionToken(refreshToken);
  const user = await User.findById(payload.sub)
    .select("_id name email phone role isActive sellerApplication.shopName sellerApplication.status +sessions");

  if (!user || user.isActive === false) {
    return null;
  }

  const now = new Date();
  const matching = (user.sessions || []).find(
    (s) => s.tokenHash === tokenHash && s.expiresAt > now
  );
  if (!matching) {
    return null;
  }

  await issueSessionTokens(res, user, {
    remember: Boolean(matching.remember),
    replaceTokenHash: tokenHash,
  });

  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    phone: user.phone || "",
    role: user.role,
    sellerApplication: user.sellerApplication || null,
  };
}

/** Revoke the current refresh token from User.sessions and clear auth cookies. */
export async function revokeSessionToken(req, res) {
  const refreshToken = req.cookies?.[env.refreshCookieName];
  clearSessionCookies(res);

  if (!refreshToken || typeof refreshToken !== "string") return;

  try {
    const payload = jwt.verify(refreshToken, env.jwtSecret);
    if (typeof payload === "object" && typeof payload.sub === "string") {
      const tokenHash = hashSessionToken(refreshToken);
      await User.updateOne(
        { _id: payload.sub },
        { $pull: { sessions: { tokenHash } } }
      );
    }
  } catch {
    // Token already expired or invalid; cookies are cleared
  }
}

