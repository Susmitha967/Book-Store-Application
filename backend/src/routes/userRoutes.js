import { Router } from "express";
import bcrypt from "bcryptjs";
import AppError from "../utils/AppError.js";
import User from "../models/User.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();
const staffRoles = ["seller", "admin"];

function userResponse(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    sellerApplication: user.sellerApplication
      ? { shopName: user.sellerApplication.shopName, status: user.sellerApplication.status }
      : null,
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

router.use(requireAuth, requireRole("admin"));

router.get("/", async (_req, res, next) => {
  try {
    const users = await User.find()
      .select("_id name email role createdAt sellerApplication.shopName sellerApplication.status")
      .sort({ createdAt: -1 })
      .lean();
    res.status(200).json({ success: true, data: users.map(userResponse) });
  } catch (error) {
    next(error);
  }
});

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

export default router;
