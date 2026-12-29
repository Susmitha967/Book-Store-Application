import { Router } from "express";
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import Book from "../models/Book.js";
import Review from "../models/Review.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

router.get("/", async (req, res, next) => {
  try {
    const { bookId } = req.query;
    if (typeof bookId !== "string" || !mongoose.isValidObjectId(bookId)) {
      return next(new AppError("A valid bookId query parameter is required.", 400));
    }
    const reviews = await Review.find({ book: bookId }).sort({ createdAt: -1 }).lean();
    res.status(200).json({
      success: true,
      data: reviews.map((review) => ({
        id: review._id.toString(),
        userName: review.userName,
        rating: review.rating,
        body: review.body,
        createdAt: review.createdAt,
      })),
    });
  } catch (error) {
    next(error);
  }
});

router.post("/", requireAuth, async (req, res, next) => {
  try {
    const { bookId, rating, body } = req.body || {};
    if (
      typeof bookId !== "string" ||
      !mongoose.isValidObjectId(bookId) ||
      !Number.isInteger(rating) ||
      rating < 1 ||
      rating > 5 ||
      typeof body !== "string" ||
      !body.trim() ||
      body.trim().length > 1000
    ) {
      return next(new AppError("Choose a 1–5 star rating and enter a review of up to 1000 characters.", 400));
    }

    const book = await Book.findById(bookId).select("_id");
    if (!book) return next(new AppError("Book not found.", 404));

    const review = await Review.findOneAndUpdate(
      { book: bookId, user: req.user.id },
      { $set: { userName: req.user.name, rating, body: body.trim() } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    res.status(201).json({
      success: true,
      data: {
        id: review._id.toString(),
        userName: review.userName,
        rating: review.rating,
        body: review.body,
        createdAt: review.createdAt,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return next(new AppError("You already reviewed this book. Try updating your review.", 409));
    }
    next(error);
  }
});

export default router;
