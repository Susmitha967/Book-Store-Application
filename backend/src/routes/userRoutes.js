/**
 * Admin-only user management routes: list users, create staff accounts, and update roles/status.
 */
import { Router } from "express";
import bcrypt from "bcryptjs";
import AppError from "../utils/AppError.js";
import User from "../models/User.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();
const staffRoles = ["seller", "admin"];

/** Serialize a User document for the admin users table. */
function userResponse(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive !== false,
    createdAt: user.createdAt,
    sellerApplication: user.sellerApplication
      ? { shopName: user.sellerApplication.shopName, status: user.sellerApplication.status }
      : null,
  };
}

/** Translate duplicate-email and validation errors into HTTP errors. */
function handleUserError(error, next) {
  if (error.code === 11000) {
    return next(new AppError("An account with this email already exists.", 409));
  }
  if (error.name === "ValidationError") {
    return next(new AppError(error.message, 400));
  }
  return next(error);
}

router.use(requireAuth, requireRole("admin"));

// List all registered user accounts sorted newest first (admin only)
router.get("/", async (_req, res, next) => {
  try {
    const users = await User.find()
      .select("_id name email role isActive createdAt sellerApplication.shopName sellerApplication.status")
      .sort({ createdAt: -1 })
      .lean();
    res.status(200).json({ success: true, data: users.map(userResponse) });
  } catch (error) {
    next(error);
  }
});

// Create a trusted seller or admin account (admin only)
router.post("/", async (req, res, next) => {
  try {
    const { name, email, password, role } = req.body || {};
    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      !name.trim() ||
      name.trim().length > 100 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      password.length < 8 ||
      Buffer.byteLength(password, "utf8") > 72 ||
      !staffRoles.includes(role)
    ) {
      return next(new AppError("Enter a valid name, email, password, and seller/admin role.", 400));
    }

    const user = await User.create({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      passwordHash: await bcrypt.hash(password, 12),
      role,
    });
    res.status(201).json({ success: true, data: userResponse(user) });
  } catch (error) {
    handleUserError(error, next);
  }
});

// Change a user's role between customer, seller, and admin (admin only)
router.patch("/:id/role", async (req, res, next) => {
  try {
    const { role } = req.body || {};
    if (!["customer", "seller", "admin"].includes(role)) {
      return next(new AppError("Role must be customer, seller, or admin.", 400));
    }
    if (req.params.id === req.user.id && role !== "admin") {
      return next(new AppError("You cannot remove your own admin role.", 400));
    }

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { role } },
      { new: true, runValidators: true }
    )
      .select("_id name email role isActive createdAt sellerApplication.shopName sellerApplication.status")
      .lean();
    if (!user) return next(new AppError("User not found.", 404));

    res.status(200).json({ success: true, data: userResponse(user) });
  } catch (error) {
    handleUserError(error, next);
  }
});

// Activate or deactivate a user account (admin only)
router.patch("/:id/status", async (req, res, next) => {
  try {
    const { isActive } = req.body || {};
    if (typeof isActive !== "boolean") {
      return next(new AppError("isActive boolean is required.", 400));
    }
    if (req.params.id === req.user.id && !isActive) {
      return next(new AppError("You cannot deactivate your own admin account.", 400));
    }

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { isActive } },
      { new: true, runValidators: true }
    )
      .select("_id name email role isActive createdAt sellerApplication.shopName sellerApplication.status")
      .lean();
    if (!user) return next(new AppError("User not found.", 404));

    res.status(200).json({ success: true, data: userResponse(user) });
  } catch (error) {
    handleUserError(error, next);
  }
});

export default router;
