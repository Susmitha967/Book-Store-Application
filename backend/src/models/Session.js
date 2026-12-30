/**
 * Mongoose schema for tracked user login sessions with TTL auto-expiry and manual revocation.
 */
import mongoose from "mongoose";

const sessionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tokenHash: { type: String, required: true, unique: true, index: true },
    device: { type: String, trim: true, maxlength: 120, default: "Unknown device" },
    userAgent: { type: String, trim: true, maxlength: 400, default: "" },
    ipAddress: { type: String, trim: true, maxlength: 64, default: "" },
    remember: { type: Boolean, default: false },
    lastActiveAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

sessionSchema.index({ user: 1, revokedAt: 1, expiresAt: 1 });

export default mongoose.models.Session || mongoose.model("Session", sessionSchema);
