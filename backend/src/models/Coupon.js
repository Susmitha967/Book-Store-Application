/**
 * Mongoose schema for promotional discount coupons (percentage/flat, min order, expiry, usage limits).
 */
import mongoose from "mongoose";

const couponSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 24 },
    discountType: { type: String, enum: ["percentage", "flat"], default: "percentage", required: true },
    percent: { type: Number, min: 1, max: 80, default: null },
    flatAmount: { type: Number, min: 0, default: 0 },
    minOrderAmount: { type: Number, min: 0, default: 0 },
    expiresAt: { type: Date, default: null },
    usageLimit: { type: Number, min: 1, default: null },
    active: { type: Boolean, default: true, required: true },
    usageCount: { type: Number, default: 0, min: 0, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

export default mongoose.models.Coupon || mongoose.model("Coupon", couponSchema);
