import mongoose from "mongoose";

const couponSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 24 },
    percent: { type: Number, required: true, min: 1, max: 80 },
    active: { type: Boolean, default: true, required: true },
    usageCount: { type: Number, default: 0, min: 0, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

export default mongoose.models.Coupon || mongoose.model("Coupon", couponSchema);
