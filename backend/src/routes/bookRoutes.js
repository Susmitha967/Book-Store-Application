/**
 * Book catalog routes: search/filter/pagination, recommendations, details, cover upload, and CRUD.
 */
import { Router } from "express";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import AppError from "../utils/AppError.js";
import Book from "../models/Book.js";
import Order from "../models/Order.js";
import User from "../models/User.js";
import { optionalAuth, requireAuth, requireRole } from "../middleware/auth.js";

const coverUploadDir = path.resolve("uploads", "covers");
fs.mkdirSync(coverUploadDir, { recursive: true });

const coverStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, coverUploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || ".jpg";
    cb(null, `cover-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
  },
});

const uploadCover = multer({
  storage: coverStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new AppError("Only JPEG, PNG, and WebP images are allowed.", 400));
    }
  },
});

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

/** Escape special regex characters in user-supplied search/filter strings. */
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Normalize a Book document into the public API response shape. */
function formatBook({ _id, seller, ...book }) {
  return {
    ...book,
    sellerId: seller ? seller.toString() : null,
    id: _id.toString(),
  };
}

/** Build a MongoDB filter object from search, category, language, price, rating, and date query params. */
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

/** Whitelist editable book fields from the request body. */
function getBookInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AppError("Book details must be sent as an object.", 400);
  }

  return editableFields.reduce((input, field) => {
    if (body[field] !== undefined) input[field] = body[field];
    return input;
  }, {});
}

/** Map Mongoose duplicate-ISBN and validation errors to HTTP errors. */
function handleBookError(error, next) {
  if (error.code === 11000) {
    return next(new AppError("A book with this ISBN already exists.", 409));
  }
  if (error.name === "ValidationError" || error.name === "CastError") {
    return next(new AppError(error.message, 400));
  }
  return next(error);
}

// List books with keyword search, advanced filters, sorting, and optional pagination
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

// Return personalized book recommendations based on orders/wishlist/cart or top-rated books
router.get("/recommendations", optionalAuth, async (req, res, next) => {
  try {
    const limit = Math.min(24, Math.max(1, Number.parseInt(req.query.limit, 10) || 8));

    if (!req.user) {
      const topBooks = await Book.find({ stock: { $gt: 0 } })
        .sort({ rating: -1, createdAt: -1 })
        .limit(limit)
        .lean();
      return res.status(200).json({ success: true, data: topBooks.map(formatBook) });
    }

    const [user, orders] = await Promise.all([
      User.findById(req.user.id).select("wishlist cart").lean(),
      Order.find({ customer: req.user.id, status: { $ne: "cancelled" } })
        .select("items")
        .lean(),
    ]);

    const excludeIds = new Set();
    const seedIds = new Set();

    for (const id of user?.wishlist || []) {
      excludeIds.add(id.toString());
      seedIds.add(id.toString());
    }
    for (const item of user?.cart || []) {
      if (item.book) {
        excludeIds.add(item.book.toString());
        seedIds.add(item.book.toString());
      }
    }
    for (const order of orders) {
      for (const item of order.items || []) {
        if (item.bookId) {
          excludeIds.add(item.bookId.toString());
          seedIds.add(item.bookId.toString());
        }
      }
    }

    const seedBooks = seedIds.size > 0
      ? await Book.find({ _id: { $in: [...seedIds] } }).select("category author").lean()
      : [];

    const preferredCategories = [...new Set(seedBooks.map((b) => b.category).filter(Boolean))];
    const preferredAuthors = [...new Set(seedBooks.map((b) => b.author).filter(Boolean))];

    let personalized = [];
    if (preferredCategories.length > 0 || preferredAuthors.length > 0) {
      personalized = await Book.find({
        stock: { $gt: 0 },
        _id: { $nin: [...excludeIds] },
        $or: [
          ...(preferredCategories.length > 0 ? [{ category: { $in: preferredCategories } }] : []),
          ...(preferredAuthors.length > 0 ? [{ author: { $in: preferredAuthors } }] : []),
        ],
      })
        .sort({ rating: -1, createdAt: -1 })
        .limit(limit)
        .lean();
    }

    if (personalized.length < limit) {
      const takenIds = new Set([...excludeIds, ...personalized.map((b) => b._id.toString())]);
      const fallback = await Book.find({
        stock: { $gt: 0 },
        _id: { $nin: [...takenIds] },
      })
        .sort({ rating: -1, createdAt: -1 })
        .limit(limit - personalized.length)
        .lean();
      personalized = [...personalized, ...fallback];
    }

    return res.status(200).json({ success: true, data: personalized.map(formatBook) });
  } catch (error) {
    next(error);
  }
});

// Fetch full details for a single book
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

// Upload a book cover image file (seller/admin) and return its static URL
router.post(
  "/upload-cover",
  requireAuth,
  requireRole("seller", "admin"),
  uploadCover.single("cover"),
  (req, res, next) => {
    if (!req.file) {
      return next(new AppError("Please upload an image file under the 'cover' field.", 400));
    }
    res.status(201).json({
      success: true,
      data: {
        coverUrl: `/uploads/covers/${req.file.filename}`,
        filename: req.file.filename,
        size: req.file.size,
      },
    });
  }
);

// Create a new book listing (seller owns its books; admin can create unowned/store books)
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

// Update an existing book (sellers restricted to their own books)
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

// Delete a book (sellers restricted to their own books)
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
