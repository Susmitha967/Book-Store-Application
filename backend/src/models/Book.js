/**
 * Mongoose schema for bookstore catalog items, pricing, stock, cover metadata, and seller ownership.
 */
import mongoose from "mongoose";

const bookSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    author: { type: String, required: true, trim: true, maxlength: 80 },
    category: { type: String, required: true, trim: true, maxlength: 60 },
    price: { type: Number, required: true, min: 0 },
    priceCurrency: { type: String, enum: ["INR"], default: "INR", required: true },
    label: { type: String, required: true },
    cover: { type: String, required: true },
    coverTitle: { type: String, required: true },
    coverId: { type: Number, min: 1 },
    isbn: { type: String, required: true, unique: true, trim: true },
    rating: { type: Number, required: true, min: 0, max: 5 },
    stock: { type: Number, required: true, min: 0 },
    description: { type: String, trim: true, maxlength: 4000, default: "" },
    publisher: { type: String, trim: true, maxlength: 120, default: "" },
    language: { type: String, trim: true, maxlength: 40, default: "English" },
    publishedDate: { type: Date, default: null },
    coverUrl: { type: String, trim: true, maxlength: 500, default: "" },
    seller: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

export default mongoose.models.Book || mongoose.model("Book", bookSchema);
