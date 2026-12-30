/**
 * Book ratings and reviews routes with verified-purchase detection and average rating sync.
 */
import { Router } from "express";
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import Book from "../models/Book.js";
import Order from "../models/Order.js";
import Review from "../models/Review.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

/** Recompute and persist a book's rounded average rating from all its reviews. */
async function recalculateBookRating(bookId) {
  const stats = await Review.aggregate([
    { $match: { book: new mongoose.Types.ObjectId(bookId) } },
    { $group: { _id: "$book", avgRating: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);

  if (stats.length > 0) {
    const rounded = Math.round(stats[0].avgRating * 10) / 10;
    await Book.updateOne({ _id: bookId }, { $set: { rating: rounded } });
  }
}

/** Serialize a Review document into the public API response shape. */
function formatReview(review) {
  return {
    id: review._id.toString(),
    bookId: review.book.toString(),
    userId: review.user.toString(),
    userName: review.userName,
    rating: review.rating,
    body: review.body,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  };
}

// List reviews for a given bookId
router.get("/", async (req, res, next) => {
  try {
    const { bookId } = req.query;
    if (typeof bookId !== "string" || !mongoose.isValidObjectId(bookId)) {
      return next(new AppError("A valid bookId query parameter is required.", 400));
    }
    const reviews = await Review.find({ book: bookId }).sort({ createdAt: -1 }).lean();
    res.status(200).json({
      success: true,
      data: reviews.map(formatReview),
    });
  } catch (error) {
    next(error);
  }
});

// Create or update the signed-in customer's review for a book and recalculate its rating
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

    const verifiedPurchase = Boolean(
      await Order.exists({
        customer: req.user.id,
        status: { $ne: "cancelled" },
        "items.bookId": bookId,
      })
    );

    const review = await Review.findOneAndUpdate(
      { book: bookId, user: req.user.id },
      { $set: { userName: req.user.name, rating, body: body.trim() } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );

    await recalculateBookRating(bookId);

    res.status(201).json({
      success: true,
      data: {
        ...formatReview(review),
        verifiedPurchase,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return next(new AppError("You already reviewed this book. Try updating your review.", 409));
    }
    next(error);
  }
});

// Edit an existing review (owner or admin) and recalculate the book's rating
router.patch("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError("Invalid review ID.", 400));
    }

    const review = await Review.findById(req.params.id);
    if (!review) {
      return next(new AppError("Review not found.", 404));
    }

    if (review.user.toString() !== req.user.id && req.user.role !== "admin") {
      return next(new AppError("You do not have permission to edit this review.", 403));
    }

    const { rating, body } = req.body || {};
    if (rating !== undefined) {
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return next(new AppError("Rating must be an integer between 1 and 5.", 400));
      }
      review.rating = rating;
    }
    if (body !== undefined) {
      if (typeof body !== "string" || !body.trim() || body.trim().length > 1000) {
        return next(new AppError("Review text must be between 1 and 1000 characters.", 400));
      }
      review.body = body.trim();
    }

    await review.save();
    await recalculateBookRating(review.book.toString());

    res.status(200).json({ success: true, data: formatReview(review) });
  } catch (error) {
    next(error);
  }
});

// Delete a review (owner or admin) and recalculate the book's rating
router.delete("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError("Invalid review ID.", 400));
    }

    const review = await Review.findById(req.params.id);
    if (!review) {
      return next(new AppError("Review not found.", 404));
    }

    if (review.user.toString() !== req.user.id && req.user.role !== "admin") {
      return next(new AppError("You do not have permission to delete this review.", 403));
    }

    const bookId = review.book.toString();
    await review.deleteOne();
    await recalculateBookRating(bookId);

    res.status(200).json({ success: true, data: { id: req.params.id } });
  } catch (error) {
    next(error);
  }
});

export default router;
