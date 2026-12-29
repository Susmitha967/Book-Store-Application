import { Router } from "express";
import AppError from "../utils/AppError.js";
import Book from "../models/Book.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();
const editableFields = ["title", "author", "category", "price", "label", "cover", "coverTitle", "coverId", "isbn", "rating", "stock"];

function getBookInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AppError("Book details must be sent as an object.", 400);
  }

  return editableFields.reduce((input, field) => {
    if (body[field] !== undefined) input[field] = body[field];
    return input;
  }, {});
}

function handleBookError(error, next) {
  if (error.code === 11000) {
    return next(new AppError("A book with this ISBN already exists.", 409));
  }
  if (error.name === "ValidationError" || error.name === "CastError") {
    return next(new AppError(error.message, 400));
  }
  return next(error);
}

router.get("/", async (_req, res, next) => {
  try {
    const books = await Book.find().sort({ createdAt: 1, _id: 1 }).lean();
    res.status(200).json({
      success: true,
      data: books.map(({ _id, seller, ...book }) => ({
        ...book,
        sellerId: seller ? seller.toString() : null,
        id: _id.toString(),
      })),
    });
  } catch (error) {
    next(error);
  }
});

router.post("/", requireAuth, requireRole("seller", "admin"), async (req, res, next) => {
  try {
    const input = getBookInput(req.body);
    if (req.user.role === "seller") input.seller = req.user.id;
    const book = await Book.create(input);
    const data = book.toObject();
    res.status(201).json({
      success: true,
      data: { ...data, sellerId: data.seller?.toString() || null, id: data._id.toString() },
    });
  } catch (error) {
    handleBookError(error, next);
  }
});

router.patch("/:id", requireAuth, requireRole("seller", "admin"), async (req, res, next) => {
  try {
    const filter = { _id: req.params.id };
    if (req.user.role === "seller") filter.seller = req.user.id;
    const book = await Book.findOneAndUpdate(filter, getBookInput(req.body), {
      new: true,
      runValidators: true,
    }).lean();
    if (!book) {
      return next(new AppError("Book not found.", 404));
    }

    const { _id, ...fields } = book;
    res.status(200).json({ success: true, data: { ...fields, sellerId: book.seller?.toString() || null, id: _id.toString() } });
  } catch (error) {
    handleBookError(error, next);
  }
});

router.delete("/:id", requireAuth, requireRole("seller", "admin"), async (req, res, next) => {
  try {
    const filter = { _id: req.params.id };
    if (req.user.role === "seller") filter.seller = req.user.id;
    const book = await Book.findOneAndDelete(filter).lean();
    if (!book) {
      return next(new AppError("Book not found.", 404));
    }
    res.status(200).json({ success: true, data: { id: book._id.toString() } });
  } catch (error) {
    handleBookError(error, next);
  }
});

export default router;
