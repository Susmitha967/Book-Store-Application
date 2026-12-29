import { Router } from "express";
import AppError from "../utils/AppError.js";
import Book from "../models/Book.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();
const editableFields = [
  "title",
  "author",
  "category",
  "price",
  "label",
  "cover",
  "coverTitle",
  "coverId",
  "coverUrl",
  "isbn",
  "rating",
  "stock",
  "description",
  "publisher",
  "language",
  "publishedDate",
];

const SORT_OPTIONS = {
  price_asc: { price: 1, _id: 1 },
  price_desc: { price: -1, _id: 1 },
  rating_desc: { rating: -1, _id: 1 },
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  title_asc: { title: 1, _id: 1 },
};

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatBook({ _id, seller, ...book }) {
  return {
    ...book,
    sellerId: seller ? seller.toString() : null,
    id: _id.toString(),
  };
}

function buildBookQuery(query) {
  const filter = {};
  const keyword = typeof query.q === "string" ? query.q.trim() : typeof query.search === "string" ? query.search.trim() : "";

  if (keyword) {
    const pattern = new RegExp(escapeRegex(keyword), "i");
    filter.$or = [
      { title: pattern },
      { author: pattern },
      { isbn: pattern },
      { publisher: pattern },
      { category: pattern },
    ];
  }

  if (typeof query.category === "string" && query.category.trim() && query.category.trim().toLowerCase() !== "all books") {
    filter.category = new RegExp(`^${escapeRegex(query.category.trim())}$`, "i");
  }

  if (typeof query.language === "string" && query.language.trim()) {
    filter.language = new RegExp(`^${escapeRegex(query.language.trim())}$`, "i");
  }

  const minPrice = query.minPrice !== undefined ? Number(query.minPrice) : NaN;
  const maxPrice = query.maxPrice !== undefined ? Number(query.maxPrice) : NaN;
  if (!Number.isNaN(minPrice) || !Number.isNaN(maxPrice)) {
    filter.price = {};
    if (!Number.isNaN(minPrice)) filter.price.$gte = minPrice;
    if (!Number.isNaN(maxPrice)) filter.price.$lte = maxPrice;
  }

  const minRating = query.minRating !== undefined ? Number(query.minRating) : NaN;
  if (!Number.isNaN(minRating)) {
    filter.rating = { $gte: minRating };
  }

  if (query.publishedFrom || query.publishedTo) {
    const dateFilter = {};
    if (query.publishedFrom) {
      const from = new Date(query.publishedFrom);
      if (!Number.isNaN(from.getTime())) dateFilter.$gte = from;
    }
    if (query.publishedTo) {
      const to = new Date(query.publishedTo);
      if (!Number.isNaN(to.getTime())) dateFilter.$lte = to;
    }
    if (Object.keys(dateFilter).length > 0) {
      filter.publishedDate = dateFilter;
    }
  }

  return filter;
}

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

router.get("/", async (req, res, next) => {
  try {
    const filter = buildBookQuery(req.query);
    const sort = SORT_OPTIONS[req.query.sort] || { createdAt: 1, _id: 1 };
    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;

    if (!hasPagination) {
      const books = await Book.find(filter).sort(sort).lean();
      return res.status(200).json({
        success: true,
        data: books.map(formatBook),
      });
    }

    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 12));
    const skip = (page - 1) * limit;

    const [books, total] = await Promise.all([
      Book.find(filter).sort(sort).skip(skip).limit(limit).lean(),
      Book.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: books.map(formatBook),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const book = await Book.findById(req.params.id).lean();
    if (!book) {
      return next(new AppError("Book not found.", 404));
    }
    res.status(200).json({ success: true, data: formatBook(book) });
  } catch (error) {
    handleBookError(error, next);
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
