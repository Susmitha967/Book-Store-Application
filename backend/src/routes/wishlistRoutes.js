/**
 * Per-user wishlist routes: list saved book IDs, toggle wishlist items, and move items to cart.
 */
import { Router } from "express";
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import Book from "../models/Book.js";
import User from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";
import { formatCartResponse } from "./cartRoutes.js";

const router = Router();
router.use(requireAuth);

// Return all book IDs saved in the signed-in user's wishlist
router.get("/", async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select("wishlist").lean();
    if (!user) return next(new AppError("Account not found.", 404));
    res.status(200).json({ success: true, data: { bookIds: (user.wishlist || []).map(String) } });
  } catch (error) {
    next(error);
  }
});

// Move a book from wishlist into the shopping cart with live stock validation
router.post("/:bookId/move-to-cart", async (req, res, next) => {
  try {
    const { bookId } = req.params;
    if (!mongoose.isValidObjectId(bookId)) {
      return next(new AppError("A valid book is required.", 400));
    }

    const book = await Book.findById(bookId).select("title stock").lean();
    if (!book) {
      return next(new AppError("Book not found.", 404));
    }

    const user = await User.findById(req.user.id).select("wishlist cart");
    if (!user) {
      return next(new AppError("Account not found.", 404));
    }

    const existing = user.cart.find((item) => item.book.toString() === bookId);
    const nextQty = (existing ? existing.quantity : 0) + 1;
    if (nextQty > 10) {
      return next(new AppError("A maximum of 10 copies per book can be added to the cart.", 400));
    }
    if (book.stock < nextQty) {
      return next(new AppError(`${book.title} does not have enough stock.`, 409));
    }

    if (existing) {
      existing.quantity = nextQty;
    } else {
      user.cart.push({ book: bookId, quantity: 1 });
    }
    user.wishlist = user.wishlist.filter((id) => id.toString() !== bookId);
    await user.save();

    const cart = await formatCartResponse(req.user.id);
    res.status(200).json({
      success: true,
      data: {
        bookIds: user.wishlist.map(String),
        cart,
      },
    });
  } catch (error) {
    next(error);
  }
});

// Add or remove a book from the user's wishlist based on boolean body.saved
router.put("/:bookId", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookId) || typeof req.body?.saved !== "boolean") {
      return next(new AppError("A valid book and saved state are required.", 400));
    }
    if (req.body.saved && !(await Book.exists({ _id: req.params.bookId }))) {
      return next(new AppError("Book not found.", 404));
    }

    const update = req.body.saved
      ? { $addToSet: { wishlist: req.params.bookId } }
      : { $pull: { wishlist: req.params.bookId } };
    const user = await User.findByIdAndUpdate(req.user.id, update, { new: true }).select("wishlist").lean();
    if (!user) return next(new AppError("Account not found.", 404));
    res.status(200).json({ success: true, data: { bookIds: (user.wishlist || []).map(String) } });
  } catch (error) {
    next(error);
  }
});

// Move a book from wishlist into the shopping cart with live stock validation
router.post("/:bookId/move-to-cart", async (req, res, next) => {
  try {
    const { bookId } = req.params;
    if (!mongoose.isValidObjectId(bookId)) {
      return next(new AppError("A valid book is required.", 400));
    }

    const book = await Book.findById(bookId).select("title stock").lean();
    if (!book) {
      return next(new AppError("Book not found.", 404));
    }

    const user = await User.findById(req.user.id).select("wishlist cart");
    if (!user) {
      return next(new AppError("Account not found.", 404));
    }

    const existing = user.cart.find((item) => item.book.toString() === bookId);
    const nextQty = (existing ? existing.quantity : 0) + 1;
    if (nextQty > 10) {
      return next(new AppError("A maximum of 10 copies per book can be added to the cart.", 400));
    }
    if (book.stock < nextQty) {
      return next(new AppError(`${book.title} does not have enough stock.`, 409));
    }

    if (existing) {
      existing.quantity = nextQty;
    } else {
      user.cart.push({ book: bookId, quantity: 1 });
    }
    user.wishlist = user.wishlist.filter((id) => id.toString() !== bookId);
    await user.save();

    const cart = await formatCartResponse(req.user.id);
    res.status(200).json({
      success: true,
      data: {
        bookIds: user.wishlist.map(String),
        cart,
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
