/**
 * Authentication, Google Sign-In, password recovery, profile/address management, and session routes.
 */
import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import env from "../config/env.js";
import AppError from "../utils/AppError.js";
import User from "../models/User.js";
import Session from "../models/Session.js";
import Notification from "../models/Notification.js";
import { requireAuth } from "../middleware/auth.js";
import {
  clearSessionCookie,
  createSessionAndSetCookie,
  formatSession,
  revokeAllUserSessions,
  revokeCurrentSession,
} from "../utils/sessionHelper.js";
import { isEmailConfigured, sendEmail } from "../utils/mailer.js";
import { verifyFirebaseIdToken } from "../utils/firebaseAdmin.js";

const router = Router();
const passwordMinLength = 8;
const resetTokenTtlMs = 15 * 60 * 1000;

/** Validate password length (8+ chars, <= 72 UTF-8 bytes for bcrypt). */
function isValidPassword(password) {
  return (
    typeof password === "string" &&
    password.length >= passwordMinLength &&
    Buffer.byteLength(password, "utf8") <= 72
  );
}

/** Hash a password reset token with SHA-256 before database storage/lookup. */
function hashResetToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

/** Format an embedded shipping address subdocument for API responses. */
function formatAddress(addr) {
  return {
    id: addr._id.toString(),
    label: addr.label || "Home",
    fullName: addr.fullName,
    phone: addr.phone,
    street: addr.street,
    city: addr.city,
    state: addr.state,
    postalCode: addr.postalCode,
    country: addr.country || "India",
    isDefault: Boolean(addr.isDefault),
  };
}

/** Serialize public user identity fields for auth responses. */
function userResponse(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    phone: user.phone || "",
    role: user.role,
  };
}

/** Translate Mongoose duplicate-email and validation errors into HTTP errors. */
function handleUserError(error, next) {
  if (error.code === 11000) {
    return next(new AppError("An account with this email already exists.", 409));
  }
  if (error.name === "ValidationError") {
    return next(new AppError(error.message, 400));
  }
  return next(error);
}

// Register a new customer account, create session cookie, and send welcome notification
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
    const session = await createSessionAndSetCookie(req, res, user);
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
    res.status(201).json({
      success: true,
      data: {
        user: userResponse(user),
        session: formatSession(session, session._id.toString()),
        notificationWarning,
      },
    });
  } catch (error) {
    handleUserError(error, next);
  }
});

// Authenticate an existing user with email/password and start a tracked session
router.post("/login", async (req, res, next) => {
  try {
    const { email, password, remember } = req.body || {};
    if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password || Buffer.byteLength(password, "utf8") > 72) {
      return next(new AppError("Enter your email and password.", 400));
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+passwordHash");
    if (!user) {
      return next(new AppError("Email or password is incorrect.", 401));
    }
    if (!user.passwordHash) {
      return next(new AppError("This account uses Google Sign-In. Please continue with Google.", 400));
    }
    if (!(await bcrypt.compare(password, user.passwordHash))) {
      return next(new AppError("Email or password is incorrect.", 401));
    }
    if (user.isActive === false) {
      return next(new AppError("Your account has been deactivated. Contact support.", 403));
    }

    const session = await createSessionAndSetCookie(req, res, user, { remember: remember === true });
    res.status(200).json({
      success: true,
      data: {
        user: userResponse(user),
        session: formatSession(session, session._id.toString()),
      },
    });
  } catch (error) {
    next(error);
  }
});

// Verify Firebase Google ID token, create/link customer account, and issue session cookie
router.post("/google", async (req, res, next) => {
  try {
    const { idToken } = req.body || {};
    if (typeof idToken !== "string" || !idToken.trim()) {
      return next(new AppError("Firebase ID token is required.", 400));
    }

    const decoded = await verifyFirebaseIdToken(idToken.trim());
    const email = typeof decoded.email === "string" ? decoded.email.trim().toLowerCase() : "";
    if (!email) {
      return next(new AppError("Google account did not provide an email address.", 400));
    }

    let user = await User.findOne({ email });
    if (!user) {
      const displayName =
        typeof decoded.name === "string" && decoded.name.trim()
          ? decoded.name.trim().slice(0, 100)
          : email.split("@")[0];

      user = await User.create({
        name: displayName,
        email,
        authProvider: "google",
        googleUid: decoded.uid || "",
        role: "customer",
      });

      try {
        await Notification.create({
          user: user._id,
          type: "welcome",
          title: "Welcome to BookNest",
          message: "Your customer account is ready via Google Sign-In.",
        });
      } catch (notificationError) {
        console.error(`Welcome notification failed for ${user.email}: ${notificationError.message}`);
      }
    } else {
      if (user.isActive === false) {
        return next(new AppError("Your account has been deactivated. Contact support.", 403));
      }
      if (!user.googleUid && decoded.uid) {
        user.googleUid = decoded.uid;
        await user.save();
      }
    }

    const session = await createSessionAndSetCookie(req, res, user, { remember: true });
    res.status(200).json({
      success: true,
      data: {
        user: userResponse(user),
        session: formatSession(session, session._id.toString()),
      },
    });
  } catch (error) {
    handleUserError(error, next);
  }
});

// Complete login after a Firebase Email/Password reset by verifying the Firebase ID token and syncing MongoDB passwordHash
router.post("/firebase-password-login", async (req, res, next) => {
  try {
    const { idToken, password, remember } = req.body || {};
    if (typeof idToken !== "string" || !idToken.trim() || !isValidPassword(password)) {
      return next(
        new AppError("Provide a valid Firebase ID token and password (8 to 72 UTF-8 bytes).", 400)
      );
    }

    const decoded = await verifyFirebaseIdToken(idToken.trim());
    const email = typeof decoded.email === "string" ? decoded.email.trim().toLowerCase() : "";
    const provider = decoded.firebase?.sign_in_provider || "";

    if (!email) {
      return next(new AppError("Firebase account did not provide an email address.", 400));
    }
    if (provider !== "password") {
      return next(new AppError("Invalid Firebase sign-in provider for password login.", 400));
    }
    // Require verified email ownership (Firebase marks email_verified=true after password reset links).
    if (decoded.email_verified !== true) {
      return next(
        new AppError("Please complete the password reset link sent to your email first.", 403)
      );
    }

    const user = await User.findOne({ email }).select("+passwordHash");
    if (!user) {
      return next(new AppError("Email or password is incorrect.", 401));
    }
    if (!user.passwordHash) {
      return next(new AppError("This account uses Google Sign-In. Please continue with Google.", 400));
    }
    if (user.isActive === false) {
      return next(new AppError("Your account has been deactivated. Contact support.", 403));
    }

    user.passwordHash = await bcrypt.hash(password, 12);
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpiresAt = undefined;
    user.sessions = [];
    await user.save();
    await revokeAllUserSessions(user._id);

    const session = await createSessionAndSetCookie(req, res, user, { remember: remember === true });
    res.status(200).json({
      success: true,
      data: {
        user: userResponse(user),
        session: formatSession(session, session._id.toString()),
      },
    });
  } catch (error) {
    next(error);
  }
});

// Return the currently signed-in user and active session metadata
router.get("/me", requireAuth, (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      user: req.user,
      session: req.session,
    },
  });
});

// Update the signed-in user's name, email, and phone number
router.patch("/me", requireAuth, async (req, res, next) => {
  try {
    const { name, email, phone } = req.body || {};
    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      !name.trim() ||
      name.trim().length > 100 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      email.trim().length > 254 ||
      (phone !== undefined && (typeof phone !== "string" || phone.trim().length > 30))
    ) {
      return next(new AppError("Enter a valid name, email address, and phone number.", 400));
    }

    const updates = {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      ...(phone !== undefined ? { phone: phone.trim() } : {}),
    };

    const user = await User.findByIdAndUpdate(
      req.user.id,
      { $set: updates },
      { new: true, runValidators: true }
    ).select("_id name email phone role sellerApplication.shopName sellerApplication.status").lean();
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
          phone: user.phone || "",
          role: user.role,
          sellerApplication: user.sellerApplication || null,
        },
      },
    });
  } catch (error) {
    handleUserError(error, next);
  }
});

// Change local account password and revoke all other active sessions
router.patch("/password", requireAuth, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (
      typeof currentPassword !== "string" ||
      !currentPassword ||
      Buffer.byteLength(currentPassword, "utf8") > 72 ||
      !isValidPassword(newPassword)
    ) {
      return next(
        new AppError(
          "Provide your current password and a new password (8 to 72 UTF-8 bytes).",
          400
        )
      );
    }

    const user = await User.findById(req.user.id).select("+passwordHash");
    if (!user) {
      return next(new AppError("Account not found.", 404));
    }
    if (!user.passwordHash) {
      return next(new AppError("This account uses Google Sign-In and does not have a local password.", 400));
    }
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      return next(new AppError("Current password is incorrect.", 401));
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.sessions = [];
    await user.save();
    await revokeAllUserSessions(user._id, { exceptSessionId: req.sessionId });
    const session = await createSessionAndSetCookie(req, res, user, { remember: req.session?.remember === true });
    if (req.sessionId) {
      await Session.updateOne({ _id: req.sessionId }, { $set: { revokedAt: new Date() } });
    }
    res.status(200).json({
      success: true,
      message: "Password updated and other sessions signed out.",
      data: { session: formatSession(session, session._id.toString()) },
    });
  } catch (error) {
    next(error);
  }
});

// Generate a 15-minute password reset token and email reset link via Google webhook/SMTP
router.post("/forgot-password", async (req, res, next) => {
  try {
    const { email } = req.body || {};
    if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return next(new AppError("Enter a valid email address.", 400));
    }

    if (env.nodeEnv === "production" && !isEmailConfigured()) {
      return next(
        new AppError(
          "Email service is not configured on the server yet. Please configure GOOGLE_EMAIL_WEBHOOK_URL or SMTP settings.",
          503
        )
      );
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() });
    let devResetData = null;
    let emailSent = false;
    let emailReason = "";

    if (user) {
      const rawToken = randomBytes(32).toString("hex");
      user.passwordResetTokenHash = hashResetToken(rawToken);
      user.passwordResetExpiresAt = new Date(Date.now() + resetTokenTtlMs);
      await user.save();

      const primaryClientUrl = env.clientUrl.split(",")[0].trim().replace(/\/+$/, "") || "http://localhost:5173";
      const resetUrl = `${primaryClientUrl}/reset-password?token=${rawToken}`;
      const mailResult = await sendEmail({
        to: user.email,
        subject: "BookNest — Password Reset Request",
        text: `Hi ${user.name},\n\nReset your BookNest password using this link (valid for 15 minutes):\n${resetUrl}\n\nReset Token: ${rawToken}\n\nIf you did not request this, you can ignore this email.`,
        html: `<p>Hi ${user.name},</p><p>Reset your BookNest password using the link below (valid for 15 minutes):</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>Reset Token: <code>${rawToken}</code></p>`,
        meta: { type: "password_reset", resetUrl, token: rawToken },
      });

      emailSent = Boolean(mailResult?.sent);
      emailReason = mailResult?.reason || "";

      if (env.nodeEnv !== "production") {
        devResetData = {
          resetToken: rawToken,
          resetUrl,
          expiresAt: user.passwordResetExpiresAt.toISOString(),
          emailSent,
          ...(emailReason ? { emailReason } : {}),
        };
      } else if (!emailSent) {
        console.error(`[forgot-password] Reset email failed for ${user.email}: ${emailReason || "unknown"}`);
        return next(
          new AppError(
            "Could not send the password reset email right now. Please try again later.",
            502
          )
        );
      }
    }

    let message = "If an account exists for that email, password reset instructions have been sent.";
    if (env.nodeEnv !== "production" && user && !emailSent) {
      message =
        emailReason === "email-provider-not-configured"
          ? "No email service is configured in backend/.env yet (add SMTP_* or GOOGLE_EMAIL_WEBHOOK_URL to send real emails). Use the reset link below for now."
          : `Could not send the email (${emailReason || "delivery failed"}). Use the reset link below for now.`;
    } else if (emailSent) {
      message = "Password reset link sent to your email. Please check your inbox and spam folder.";
    }

    res.status(200).json({
      success: true,
      message,
      ...(devResetData ? { data: devResetData } : {}),
    });
  } catch (error) {
    next(error);
  }
});

// Verify reset token, update password hash, revoke old sessions, and sign the user in
router.post("/reset-password", async (req, res, next) => {
  try {
    const { token, password } = req.body || {};
    if (typeof token !== "string" || !token.trim() || !isValidPassword(password)) {
      return next(
        new AppError("Provide a valid reset token and a password (8 to 72 UTF-8 bytes).", 400)
      );
    }

    const tokenHash = hashResetToken(token.trim());
    const user = await User.findOne({
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: new Date() },
    }).select("+passwordResetTokenHash +passwordResetExpiresAt");

    if (!user) {
      return next(new AppError("Password reset token is invalid or has expired.", 400));
    }

    user.passwordHash = await bcrypt.hash(password, 12);
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpiresAt = undefined;
    user.sessions = [];
    await user.save();
    await revokeAllUserSessions(user._id);
    const session = await createSessionAndSetCookie(req, res, user);
    res.status(200).json({
      success: true,
      message: "Password has been reset successfully.",
      data: {
        user: userResponse(user),
        session: formatSession(session, session._id.toString()),
      },
    });
  } catch (error) {
    next(error);
  }
});

// List the user's saved shipping addresses
router.get("/addresses", requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select("addresses").lean();
    if (!user) {
      return next(new AppError("Account not found.", 404));
    }
    res.status(200).json({
      success: true,
      data: (user.addresses || []).map(formatAddress),
    });
  } catch (error) {
    next(error);
  }
});

// Add a new saved shipping address (automatically default if first or requested)
router.post("/addresses", requireAuth, async (req, res, next) => {
  try {
    const { label, fullName, phone, street, city, state, postalCode, country, isDefault } = req.body || {};
    const user = await User.findById(req.user.id);
    if (!user) {
      return next(new AppError("Account not found.", 404));
    }

    const makeDefault = isDefault === true || user.addresses.length === 0;
    if (makeDefault) {
      user.addresses.forEach((addr) => {
        addr.isDefault = false;
      });
    }

    user.addresses.push({
      label,
      fullName,
      phone,
      street,
      city,
      state,
      postalCode,
      country,
      isDefault: makeDefault,
    });
    await user.save();

    res.status(201).json({
      success: true,
      data: user.addresses.map(formatAddress),
    });
  } catch (error) {
    handleUserError(error, next);
  }
});

// Edit an existing saved shipping address or promote it to default
router.patch("/addresses/:addressId", requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return next(new AppError("Account not found.", 404));
    }

    const address = user.addresses.id(req.params.addressId);
    if (!address) {
      return next(new AppError("Address not found.", 404));
    }

    const allowed = ["label", "fullName", "phone", "street", "city", "state", "postalCode", "country"];
    allowed.forEach((field) => {
      if (req.body?.[field] !== undefined) {
        address[field] = req.body[field];
      }
    });

    if (req.body?.isDefault === true) {
      user.addresses.forEach((addr) => {
        addr.isDefault = addr._id.equals(address._id);
      });
    }

    await user.save();
    res.status(200).json({
      success: true,
      data: user.addresses.map(formatAddress),
    });
  } catch (error) {
    handleUserError(error, next);
  }
});

// Delete a saved shipping address (reassigning default if needed)
router.delete("/addresses/:addressId", requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return next(new AppError("Account not found.", 404));
    }

    const address = user.addresses.id(req.params.addressId);
    if (!address) {
      return next(new AppError("Address not found.", 404));
    }

    const wasDefault = address.isDefault;
    address.deleteOne();
    if (wasDefault && user.addresses.length > 0) {
      user.addresses[0].isDefault = true;
    }

    await user.save();
    res.status(200).json({
      success: true,
      data: user.addresses.map(formatAddress),
    });
  } catch (error) {
    handleUserError(error, next);
  }
});

// Rotate the current session into a fresh Session document and JWT cookie
router.post("/refresh", requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return next(new AppError("Account not found.", 404));
    }
    const oldSessionId = req.sessionId;
    const session = await createSessionAndSetCookie(req, res, user, {
      remember: req.session?.remember === true,
    });
    if (oldSessionId) {
      await Session.updateOne({ _id: oldSessionId }, { $set: { revokedAt: new Date() } });
    }
    res.status(200).json({
      success: true,
      data: {
        user: userResponse(user),
        session: formatSession(session, session._id.toString()),
      },
    });
  } catch (error) {
    next(error);
  }
});

// List all active (non-revoked, unexpired) sessions for the signed-in user
router.get("/sessions", requireAuth, async (req, res, next) => {
  try {
    const sessions = await Session.find({
      user: req.user.id,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    })
      .sort({ lastActiveAt: -1, createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      data: sessions.map((session) => formatSession(session, req.sessionId)),
    });
  } catch (error) {
    next(error);
  }
});

// Sign out all other devices while keeping the current session active
router.post("/sessions/revoke-others", requireAuth, async (req, res, next) => {
  try {
    const revokedCount = await revokeAllUserSessions(req.user.id, { exceptSessionId: req.sessionId });
    res.status(200).json({
      success: true,
      message: revokedCount > 0 ? `Signed out of ${revokedCount} other device(s).` : "No other active sessions found.",
      data: { revokedCount },
    });
  } catch (error) {
    next(error);
  }
});

// Sign out all devices including the current session
router.post("/sessions/revoke-all", requireAuth, async (req, res, next) => {
  try {
    const revokedCount = await revokeAllUserSessions(req.user.id);
    clearSessionCookie(res);
    res.status(200).json({
      success: true,
      message: "Signed out of all devices.",
      data: { revokedCount },
    });
  } catch (error) {
    next(error);
  }
});

// Revoke a specific session by ID
router.delete("/sessions/:sessionId", requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.sessionId)) {
      return next(new AppError("Invalid session ID.", 400));
    }

    const session = await Session.findOneAndUpdate(
      { _id: req.params.sessionId, user: req.user.id, revokedAt: null },
      { $set: { revokedAt: new Date() } },
      { new: true }
    ).lean();

    if (!session) {
      return next(new AppError("Session not found or already signed out.", 404));
    }

    const signedOutCurrent = req.params.sessionId === req.sessionId;
    if (signedOutCurrent) {
      clearSessionCookie(res);
    }

    res.status(200).json({
      success: true,
      data: { revokedSessionId: req.params.sessionId, signedOutCurrent },
    });
  } catch (error) {
    next(error);
  }
});

// Revoke the current session and clear the HTTP-only auth cookie
router.post("/logout", async (req, res) => {
  await revokeCurrentSession(req);
  clearSessionCookie(res);
  res.status(200).json({ success: true });
});

export default router;
