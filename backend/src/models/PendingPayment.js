/**
 * Mongoose schema for temporary checkout intents awaiting Razorpay/Stripe payment completion (TTL 24h).
 */
import mongoose from "mongoose";

const pendingItemSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1, max: 10 },
  },
  { _id: false }
);

const pendingPaymentSchema = new mongoose.Schema(
  {
    provider: { type: String, required: true, enum: ["razorpay", "stripe"] },
    providerOrderId: { type: String, required: true, unique: true, trim: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    customer: {
      name: { type: String, required: true, trim: true, maxlength: 100 },
      email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
      phone: { type: String, required: true, trim: true, maxlength: 20 },
      address: { type: String, required: true, trim: true, maxlength: 250 },
    },
    items: { type: [pendingItemSchema], required: true },
    couponCode: { type: String, trim: true, uppercase: true, default: "" },
    amount: { type: Number, required: true, min: 0 },
    amountInPaise: { type: Number, required: true, min: 1 },
    currency: { type: String, default: "INR" },
    clearCart: { type: Boolean, default: false },
    status: { type: String, enum: ["pending", "completed", "failed"], default: "pending" },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", default: null },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
      index: { expireAfterSeconds: 0 },
    },
  },
  { timestamps: true }
);

export default mongoose.models.PendingPayment || mongoose.model("PendingPayment", pendingPaymentSchema);
