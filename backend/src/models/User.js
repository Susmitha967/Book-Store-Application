/**
 * Mongoose schema for user accounts, roles, saved addresses, cart, wishlist, and seller applications.
 */
import mongoose from "mongoose";

// Embedded seller onboarding application submitted by a customer
const sellerApplicationSchema = new mongoose.Schema(
  {
    shopName: { type: String, required: true, trim: true, maxlength: 100 },
    message: { type: String, trim: true, maxlength: 1000, default: "" },
    status: { type: String, required: true, enum: ["pending", "approved", "rejected"], default: "pending" },
    submittedAt: { type: Date, required: true, default: Date.now },
    reviewedAt: { type: Date },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { _id: false }
);

// Embedded saved shipping address for checkout
const addressSchema = new mongoose.Schema(
  {
    label: { type: String, trim: true, maxlength: 40, default: "Home" },
    fullName: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    street: { type: String, required: true, trim: true, maxlength: 200 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    state: { type: String, required: true, trim: true, maxlength: 80 },
    postalCode: { type: String, required: true, trim: true, maxlength: 20 },
    country: { type: String, required: true, trim: true, maxlength: 80, default: "India" },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true }
);

// Embedded persistent shopping cart line item
const cartItemSchema = new mongoose.Schema(
  {
    book: { type: mongoose.Schema.Types.ObjectId, ref: "Book", required: true },
    quantity: { type: Number, required: true, min: 1, max: 10, default: 1 },
  },
  { _id: false }
);

const sessionSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true },
    remember: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    phone: { type: String, trim: true, maxlength: 30, default: "" },
    passwordHash: { type: String, required: false, select: false },
    authProvider: { type: String, enum: ["local", "google"], default: "local" },
    googleUid: { type: String, trim: true, default: "" },
    role: { type: String, required: true, enum: ["customer", "seller", "admin"], default: "customer" },
    isActive: { type: Boolean, default: true },
    addresses: { type: [addressSchema], default: [] },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date, select: false },
    sessions: { type: [sessionSchema], default: [], select: false },
    sellerApplication: { type: sellerApplicationSchema, default: undefined },
    wishlist: [{ type: mongoose.Schema.Types.ObjectId, ref: "Book" }],
    cart: { type: [cartItemSchema], default: [] },
  },
  { timestamps: true }
);

export default mongoose.models.User || mongoose.model("User", userSchema);
