/**
 * Mongoose schema for customer orders, line items, payment references, return requests, and fulfillment status.
 */
import mongoose from "mongoose";

// Snapshot of a purchased book at checkout time
const orderItemSchema = new mongoose.Schema(
  {
    bookId: { type: mongoose.Schema.Types.ObjectId, ref: "Book", required: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    title: { type: String, required: true },
    author: { type: String, required: true },
    isbn: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1, max: 10 },
  },
  { _id: false }
);

// Tracks post-delivery return request lifecycle
const returnRequestSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ["none", "requested", "approved", "rejected", "completed"],
      default: "none",
    },
    reason: { type: String, trim: true, maxlength: 120, default: "" },
    note: { type: String, trim: true, maxlength: 500, default: "" },
    requestedAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    resolutionNote: { type: String, trim: true, maxlength: 500, default: "" },
  },
  { _id: false }
);

const trackingEventSchema = new mongoose.Schema(
  {
    status: { type: String, required: true, trim: true, maxlength: 40 },
    label: { type: String, required: true, trim: true, maxlength: 120 },
    location: { type: String, trim: true, maxlength: 120, default: "" },
    note: { type: String, trim: true, maxlength: 300, default: "" },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    trackingNumber: { type: String, trim: true, uppercase: true, default: "" },
    carrier: { type: String, trim: true, maxlength: 80, default: "BookNest Express" },
    estimatedDeliveryDate: { type: Date, default: null },
    trackingEvents: { type: [trackingEventSchema], default: [] },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    customerName: { type: String, required: true, trim: true, maxlength: 100 },
    customerEmail: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    phone: { type: String, required: true, trim: true, maxlength: 20 },
    address: { type: String, required: true, trim: true, maxlength: 250 },
    items: { type: [orderItemSchema], required: true, validate: [(items) => items.length > 0, "An order needs at least one book."] },
    subtotal: { type: Number, required: true, min: 0 },
    shipping: { type: Number, required: true, min: 0 },
    discount: { type: Number, required: true, min: 0, default: 0 },
    total: { type: Number, required: true, min: 0 },
    couponCode: { type: String, trim: true, uppercase: true },
    paymentMethod: { type: String, required: true, enum: ["cod", "razorpay", "stripe"], default: "cod" },
    paymentStatus: { type: String, required: true, enum: ["pending", "paid", "failed", "refunded"], default: "pending" },
    razorpayOrderId: { type: String, trim: true, default: "" },
    stripeSessionId: { type: String, trim: true, default: "" },
    paymentId: { type: String, trim: true, default: "" },
    deliveredAt: { type: Date, default: null },
    returnWindowDays: { type: Number, default: 7, min: 1, max: 30 },
    returnRequest: { type: returnRequestSchema, default: () => ({ status: "none" }) },
    status: {
      type: String,
      required: true,
      enum: ["pending", "confirmed", "processing", "packed", "shipped", "delivered", "cancelled", "returned"],
      default: "processing",
    },
  },
  { timestamps: true }
);

// Partial unique indexes prevent duplicate orders from retried payment webhooks
orderSchema.index(
  { razorpayOrderId: 1 },
  { unique: true, partialFilterExpression: { razorpayOrderId: { $gt: "" } } }
);
// Partial unique indexes prevent duplicate orders from retried payment webhooks
orderSchema.index(
  { stripeSessionId: 1 },
  { unique: true, partialFilterExpression: { stripeSessionId: { $gt: "" } } }
);
orderSchema.index(
  { trackingNumber: 1 },
  { unique: true, partialFilterExpression: { trackingNumber: { $gt: "" } } }
);

export default mongoose.models.Order || mongoose.model("Order", orderSchema);
