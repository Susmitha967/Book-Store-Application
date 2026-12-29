import { Router } from "express";
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import Coupon from "../models/Coupon.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();

function couponResponse(coupon) {
  return {
    id: coupon._id.toString(),
    code: coupon.code,
    percent: coupon.percent,
    active: coupon.active,
    usageCount: coupon.usageCount,
    createdAt: coupon.createdAt,
  };
}

router.post("/validate", async (req, res, next) => {
  try {
    const code = typeof req.body?.code === "string" ? req.body.code.trim().toUpperCase() : "";
    if (!code || code.length > 24) {
      return next(new AppError("Enter a valid coupon code.", 400));
    }
    const coupon = await Coupon.findOne({ code, active: true }).lean();
    if (!coupon) return next(new AppError("That coupon is not valid or active.", 404));
    res.status(200).json({ success: true, data: { coupon: couponResponse(coupon) } });
  } catch (error) {
    next(error);
  }
});

router.use(requireAuth, requireRole("admin"));

router.get("/", async (_req, res, next) => {
  try {
    const coupons = await Coupon.find().sort({ createdAt: -1 }).lean();
    res.status(200).json({ success: true, data: coupons.map(couponResponse) });
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const { code, percent } = req.body || {};
    if (
      typeof code !== "string" ||
      !/^[A-Z0-9_-]{3,24}$/i.test(code.trim()) ||
      !Number.isInteger(percent) ||
      percent < 1 ||
      percent > 80
    ) {
      return next(new AppError("Enter a 3–24 character coupon code and a discount from 1 to 80 percent.", 400));
    }
    const coupon = await Coupon.create({
      code: code.trim().toUpperCase(),
      percent,
      createdBy: req.user.id,
    });
    res.status(201).json({ success: true, data: couponResponse(coupon) });
  } catch (error) {
    if (error.code === 11000) return next(new AppError("That coupon code already exists.", 409));
    next(error);
  }
});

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
