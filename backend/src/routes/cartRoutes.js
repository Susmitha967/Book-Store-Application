/**
 * Persistent per-user shopping cart routes with live stock validation.
 */
import { Router } from "express";
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import Book from "../models/Book.js";
import User from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

/** Populate the user's cart items and compute line totals, subtotal, and item count. */
export async function formatCartResponse(userId) {
  const user = await User.findById(userId)
    .select("cart")
    .populate("cart.book", "title author price stock cover coverTitle coverId coverUrl isbn")
    .lean();

  if (!user) {
    throw new AppError("Account not found.", 404);
  }

  const items = (user.cart || [])
    .filter((entry) => entry.book)
    .map((entry) => {
      const book = entry.book;
      return {
        bookId: book._id.toString(),
        title: book.title,
        author: book.author,
        isbn: book.isbn,
        price: book.price,
        stock: book.stock,
        cover: book.cover,
        coverTitle: book.coverTitle,
        coverId: book.coverId || null,
        coverUrl: book.coverUrl || "",
        quantity: entry.quantity,
        lineTotal: Math.round(book.price * entry.quantity * 100) / 100,
      };
    });

  const subtotal = Math.round(items.reduce((sum, item) => sum + item.lineTotal, 0) * 100) / 100;
  return { items, subtotal, itemCount: items.reduce((sum, item) => sum + item.quantity, 0) };
}

// Fetch the signed-in user's shopping cart
router.get("/", async (req, res, next) => {
  try {
    const cart = await formatCartResponse(req.user.id);
    res.status(200).json({ success: true, data: cart });
  } catch (error) {
    next(error);
  }
});

// Add a book to the cart or increment its quantity with stock enforcement
router.post("/items", async (req, res, next) => {
  try {
    const { bookId, quantity = 1 } = req.body || {};
    if (!mongoose.isValidObjectId(bookId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      return next(new AppError("Provide a valid bookId and quantity (1 to 10).", 400));
    }

    const book = await Book.findById(bookId).select("title stock").lean();
    if (!book) {
      return next(new AppError("Book not found.", 404));
    }

    const user = await User.findById(req.user.id).select("cart");
    if (!user) {
      return next(new AppError("Account not found.", 404));
    }

    const existing = user.cart.find((item) => item.book.toString() === bookId);
    const nextQty = (existing ? existing.quantity : 0) + quantity;
    if (nextQty > 10) {
      return next(new AppError("A maximum of 10 copies per book can be added to the cart.", 400));
    }
    if (book.stock < nextQty) {
      return next(new AppError(`${book.title} only has ${book.stock} in stock.`, 409));
    }

    if (existing) {
      existing.quantity = nextQty;
    } else {
      user.cart.push({ book: bookId, quantity: nextQty });
    }
    await user.save();

    const cart = await formatCartResponse(req.user.id);
    res.status(200).json({ success: true, data: cart });
  } catch (error) {
    next(error);
  }
});

// Update item quantity in the cart (quantity 0 removes the item)
router.patch("/items/:bookId", async (req, res, next) => {
  try {
    const { bookId } = req.params;
    const { quantity } = req.body || {};
    if (!mongoose.isValidObjectId(bookId) || !Number.isInteger(quantity) || quantity < 0 || quantity > 10) {
      return next(new AppError("Provide a valid bookId and quantity (0 to 10).", 400));
    }

    const user = await User.findById(req.user.id).select("cart");
    if (!user) {
      return next(new AppError("Account not found.", 404));
    }

    const index = user.cart.findIndex((item) => item.book.toString() === bookId);
    if (index === -1) {
      return next(new AppError("Book is not in your cart.", 404));
    }

    if (quantity === 0) {
      user.cart.splice(index, 1);
    } else {
      const book = await Book.findById(bookId).select("title stock").lean();
      if (!book) {
        return next(new AppError("Book not found.", 404));
      }
      if (book.stock < quantity) {
        return next(new AppError(`${book.title} only has ${book.stock} in stock.`, 409));
      }
      user.cart[index].quantity = quantity;
    }

    await user.save();
    const cart = await formatCartResponse(req.user.id);
    res.status(200).json({ success: true, data: cart });
  } catch (error) {
    next(error);
  }
});

// Remove a specific book from the cart
router.delete("/items/:bookId", async (req, res, next) => {
  try {
    const { bookId } = req.params;
    if (!mongoose.isValidObjectId(bookId)) {
      return next(new AppError("Invalid bookId.", 400));
    }

    await User.findByIdAndUpdate(req.user.id, { $pull: { cart: { book: bookId } } });
    const cart = await formatCartResponse(req.user.id);
    res.status(200).json({ success: true, data: cart });
  } catch (error) {
    next(error);
  }
});

// Clear all items from the cart
router.delete("/", async (req, res, next) => {
  try {
    await User.findByIdAndUpdate(req.user.id, { $set: { cart: [] } });
    res.status(200).json({ success: true, data: { items: [], subtotal: 0, itemCount: 0 } });
  } catch (error) {
    next(error);
  }
});

export default router;

