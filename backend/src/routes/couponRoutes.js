/**
 * Promotional coupon routes: public validation with discount calculation and admin CRUD.
 */
import { Router } from "express";
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import Coupon from "../models/Coupon.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { calculateCouponDiscount, validateCouponForSubtotal } from "../utils/checkoutHelper.js";

const router = Router();

/** Serialize a Coupon document into the public API response shape. */
function couponResponse(coupon) {
  return {
    id: coupon._id.toString(),
    code: coupon.code,
    discountType: coupon.discountType || "percentage",
    percent: coupon.percent,
    flatAmount: coupon.flatAmount || 0,
    minOrderAmount: coupon.minOrderAmount || 0,
    expiresAt: coupon.expiresAt || null,
    usageLimit: coupon.usageLimit ?? null,
    active: coupon.active,
    usageCount: coupon.usageCount,
    createdAt: coupon.createdAt,
  };
}

// Validate a coupon code against active status, expiry, usage limit, and optional subtotal
router.post("/validate", async (req, res, next) => {
  try {
    const code = typeof req.body?.code === "string" ? req.body.code.trim().toUpperCase() : "";
    if (!code || code.length > 24) {
      return next(new AppError("Enter a valid coupon code.", 400));
    }

    const rawSubtotal = req.body?.subtotal;
    const subtotal = rawSubtotal !== undefined ? Number(rawSubtotal) : undefined;
    if (subtotal !== undefined && (Number.isNaN(subtotal) || subtotal < 0)) {
      return next(new AppError("Subtotal must be a non-negative number.", 400));
    }

    const coupon = await validateCouponForSubtotal(code, subtotal);
    const discountAmount = subtotal !== undefined ? calculateCouponDiscount(coupon, subtotal) : undefined;

    res.status(200).json({
      success: true,
      data: {
        coupon: couponResponse(coupon),
        ...(discountAmount !== undefined
          ? {
              discountAmount,
              finalSubtotal: Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100),
            }
          : {}),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.use(requireAuth, requireRole("admin"));

// List all coupons (admin only)
router.get("/", async (_req, res, next) => {
  try {
    const coupons = await Coupon.find().sort({ createdAt: -1 }).lean();
    res.status(200).json({ success: true, data: coupons.map(couponResponse) });
  } catch (error) {
    next(error);
  }
});

// Create a percentage or flat-amount coupon (admin only)
router.post("/", async (req, res, next) => {
  try {
    const {
      code,
      discountType = "percentage",
      percent,
      flatAmount,
      minOrderAmount = 0,
      expiresAt = null,
      usageLimit = null,
    } = req.body || {};

    if (typeof code !== "string" || !/^[A-Z0-9_-]{3,24}$/i.test(code.trim())) {
      return next(new AppError("Enter a 3–24 character coupon code.", 400));
    }
    if (!["percentage", "flat"].includes(discountType)) {
      return next(new AppError("discountType must be percentage or flat.", 400));
    }
    if (discountType === "percentage" && (!Number.isInteger(percent) || percent < 1 || percent > 80)) {
      return next(new AppError("Enter a percentage discount from 1 to 80.", 400));
    }
    if (discountType === "flat" && (typeof flatAmount !== "number" || flatAmount <= 0)) {
      return next(new AppError("Enter a positive flat discount amount.", 400));
    }

    const coupon = await Coupon.create({
      code: code.trim().toUpperCase(),
      discountType,
      percent: discountType === "percentage" ? percent : null,
      flatAmount: discountType === "flat" ? flatAmount : 0,
      minOrderAmount: Math.max(0, Number(minOrderAmount) || 0),
      expiresAt: expiresAt ? new Date(expiresAt) : null,
      usageLimit: usageLimit !== null && usageLimit !== undefined ? Number(usageLimit) : null,
      createdBy: req.user.id,
    });
    res.status(201).json({ success: true, data: couponResponse(coupon) });
  } catch (error) {
    if (error.code === 11000) return next(new AppError("That coupon code already exists.", 409));
    if (error.name === "ValidationError") return next(new AppError(error.message, 400));
    next(error);
  }
});

// Activate or deactivate an existing coupon (admin only)
router.patch("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id) || typeof req.body?.active !== "boolean") {
      return next(new AppError("A valid coupon and active state are required.", 400));
    }
    const coupon = await Coupon.findByIdAndUpdate(
      req.params.id,
      { $set: { active: req.body.active } },
      { new: true, runValidators: true }
    ).lean();
    if (!coupon) return next(new AppError("Coupon not found.", 404));
    res.status(200).json({ success: true, data: couponResponse(coupon) });
  } catch (error) {
    next(error);
  }
});

export default router;
