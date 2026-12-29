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
      .select("_id name email phone role sellerApplication.shopName sellerApplication.status")
      .lean();
    if (!user) {
      return next(new AppError("Your session is no longer valid. Please sign in again.", 401));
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

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError("You do not have permission to perform this action.", 403));
    }
    return next();
  };
}
