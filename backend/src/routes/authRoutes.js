import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import env from "../config/env.js";
import AppError from "../utils/AppError.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();
const passwordMinLength = 8;
const sessionMaxAge = 30 * 24 * 60 * 60 * 1000;

function setSessionCookie(res, user, { remember = false } = {}) {
  const token = jwt.sign(
    { sub: user._id.toString() },
    env.jwtSecret,
    { expiresIn: remember ? "30d" : "1d" }
  );
  res.cookie(env.authCookieName, token, {
    httpOnly: true,
    secure: env.nodeEnv === "production",
    sameSite: "lax",
    ...(remember ? { maxAge: sessionMaxAge } : {}),
    path: "/",
  });
}

function userResponse(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

function handleUserError(error, next) {
  if (error.code === 11000) {
    return next(new AppError("An account with this email already exists.", 409));
  }
  if (error.name === "ValidationError") {
    return next(new AppError(error.message, 400));
  }
  return next(error);
}

router.post("/signup", async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};
    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      !name.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      password.length < passwordMinLength ||
      Buffer.byteLength(password, "utf8") > 72
    ) {
      return next(new AppError("Enter a name, valid email, and password with at least 8 characters and at most 72 UTF-8 bytes.", 400));
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      passwordHash,
      role: "customer",
    });
    setSessionCookie(res, user);
    let notificationWarning = "";
    try {
      await Notification.create({
        user: user._id,
        type: "welcome",
        title: "Welcome to BookNest",
        message: "Your customer account is ready. Save books and keep track of your orders here.",
      });
    } catch (notificationError) {
      notificationWarning = "Account created, but the welcome notification could not be saved.";
      console.error(`Welcome notification creation failed for ${user.email}: ${notificationError.message}`);
    }
    res.status(201).json({ success: true, data: { user: userResponse(user), notificationWarning } });
  } catch (error) {
    handleUserError(error, next);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const { email, password, remember } = req.body || {};
    if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password || Buffer.byteLength(password, "utf8") > 72) {
      return next(new AppError("Enter your email and password.", 400));
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+passwordHash");
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return next(new AppError("Email or password is incorrect.", 401));
    }

    setSessionCookie(res, user, { remember: remember === true });
    res.status(200).json({ success: true, data: { user: userResponse(user) } });
  } catch (error) {
    next(error);
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.status(200).json({ success: true, data: { user: req.user } });
});

router.patch("/me", requireAuth, async (req, res, next) => {
  try {
    const { name, email } = req.body || {};
    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      !name.trim() ||
      name.trim().length > 100 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      email.trim().length > 254
    ) {
      return next(new AppError("Enter a valid name and email address.", 400));
    }

    const user = await User.findByIdAndUpdate(
      req.user.id,
      { $set: { name: name.trim(), email: email.trim().toLowerCase() } },
      { new: true, runValidators: true }
    ).select("_id name email role sellerApplication.shopName sellerApplication.status").lean();
    if (!user) {
      return next(new AppError("Account not found.", 404));
    }
    res.status(200).json({
      success: true,
      data: {
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          role: user.role,
          sellerApplication: user.sellerApplication || null,
        },
      },
    });
  } catch (error) {
    handleUserError(error, next);
  }
});

router.post("/logout", (_req, res) => {
  res.clearCookie(env.authCookieName, {
    httpOnly: true,
    secure: env.nodeEnv === "production",
    sameSite: "lax",
    path: "/",
  });
  res.status(200).json({ success: true });
});

export default router;
