import jwt from "jsonwebtoken";
import env from "../config/env.js";
import AppError from "../utils/AppError.js";
import User from "../models/User.js";

export async function requireAuth(req, _res, next) {
  const token = req.cookies?.[env.authCookieName];
  if (!token) {
    return next(new AppError("Please sign in to continue.", 401));
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret);
    if (typeof payload !== "object" || typeof payload.sub !== "string") {
      return next(new AppError("Your session is invalid. Please sign in again.", 401));
    }

    const user = await User.findById(payload.sub)
      .select("_id name email phone role isActive sellerApplication.shopName sellerApplication.status")
      .lean();
    if (!user) {
      return next(new AppError("Your session is no longer valid. Please sign in again.", 401));
    }
    if (user.isActive === false) {
      return next(new AppError("Your account has been deactivated. Contact support.", 403));
    }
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
      return next(new AppError("Your session expired. Please sign in again.", 401));
    }
    return next(error);
  }
}

export async function optionalAuth(req, _res, next) {
  const token = req.cookies?.[env.authCookieName];
  if (!token) return next();

  try {
    const payload = jwt.verify(token, env.jwtSecret);
    if (typeof payload === "object" && typeof payload.sub === "string") {
      const user = await User.findById(payload.sub)
        .select("_id name email phone role isActive")
        .lean();
      if (user && user.isActive !== false) {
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
    // Ignore invalid/expired token for optional auth routes
  }
  return next();
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError("You do not have permission to perform this action.", 403));
    }
    return next();
  };
}
