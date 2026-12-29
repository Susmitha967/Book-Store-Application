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
    seller: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

export default mongoose.models.Book || mongoose.model("Book", bookSchema);
