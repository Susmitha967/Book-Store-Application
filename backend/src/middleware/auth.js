/**
 * Authentication and Role-Based Access Control (RBAC) middleware backed by DB-tracked sessions.
 */
import jwt from "jsonwebtoken";
import env from "../config/env.js";
import AppError from "../utils/AppError.js";
import Session from "../models/Session.js";
import User from "../models/User.js";
import {
  clearSessionCookie,
  hashSessionId,
  LAST_ACTIVE_THROTTLE_MS,
} from "../utils/sessionHelper.js";

/** Verify JWT signature and confirm the backing Session record is active and not revoked. */
async function resolveActiveSession(token) {
  const payload = jwt.verify(token, env.jwtSecret);
  if (typeof payload !== "object" || typeof payload.sub !== "string" || typeof payload.jti !== "string") {
    return null;
  }

  const now = new Date();
  const session = await Session.findOne({
    tokenHash: hashSessionId(payload.jti),
    user: payload.sub,
    revokedAt: null,
    expiresAt: { $gt: now },
  }).lean();

  if (!session) return null;

  if (!session.lastActiveAt || now.getTime() - new Date(session.lastActiveAt).getTime() > LAST_ACTIVE_THROTTLE_MS) {
    Session.updateOne({ _id: session._id }, { $set: { lastActiveAt: now } }).catch(() => {});
  }

  return { payload, session };
}

/** Require a valid, non-revoked session cookie; sets req.user and req.sessionId. */
export async function requireAuth(req, res, next) {
  const token = req.cookies?.[env.authCookieName];
  if (!token) {
    return next(new AppError("Please sign in to continue.", 401));
  }

  try {
    const resolved = await resolveActiveSession(token);
    if (!resolved) {
      clearSessionCookie(res);
      return next(new AppError("Your session has expired or been signed out. Please sign in again.", 401));
    }

    const user = await User.findById(resolved.payload.sub)
      .select("_id name email phone role isActive sellerApplication.shopName sellerApplication.status")
      .lean();
    if (!user) {
      clearSessionCookie(res);
      return next(new AppError("Your session is no longer valid. Please sign in again.", 401));
    }
    if (user.isActive === false) {
      clearSessionCookie(res);
      return next(new AppError("Your account has been deactivated. Contact support.", 403));
    }

    req.sessionId = resolved.session._id.toString();
    req.session = {
      id: req.sessionId,
      remember: Boolean(resolved.session.remember),
      expiresAt: resolved.session.expiresAt,
      lastActiveAt: resolved.session.lastActiveAt,
    };
    req.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      phone: user.phone || "",
      role: user.role,
      sellerApplication: user.sellerApplication || null,
    };
    return next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      clearSessionCookie(res);
      return next(new AppError("Your session expired. Please sign in again.", 401));
    }
    return next(error);
  }
}

/** Populate req.user when a valid session exists, but allow anonymous requests through. */
export async function optionalAuth(req, _res, next) {
  const token = req.cookies?.[env.authCookieName];
  if (!token) return next();

  try {
    const resolved = await resolveActiveSession(token);
    if (resolved) {
      const user = await User.findById(resolved.payload.sub)
        .select("_id name email phone role isActive")
        .lean();
      if (user && user.isActive !== false) {
        req.sessionId = resolved.session._id.toString();
        req.user = {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          phone: user.phone || "",
          role: user.role,
        };
      }
    }
  } catch {
    // Ignore errors for optional auth
  }
  return next();
}

/** Restrict route access to users whose role matches one of the allowed roles. */
export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError("You do not have permission to perform this action.", 403));
    }
    return next();
  };
}
