import { Router } from "express";
import AppError from "../utils/AppError.js";
import Category from "../models/Category.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();

function toSlug(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function formatCategory(cat) {
  return {
    id: cat._id.toString(),
    name: cat.name,
    slug: cat.slug,
    description: cat.description || "",
    isActive: Boolean(cat.isActive),
    createdAt: cat.createdAt,
    updatedAt: cat.updatedAt,
  };
}

function handleCategoryError(error, next) {
  if (error.code === 11000) {
    return next(new AppError("A category with this name or slug already exists.", 409));
  }
  if (error.name === "ValidationError" || error.name === "CastError") {
    return next(new AppError(error.message, 400));
  }
  return next(error);
}

router.get("/", async (req, res, next) => {
  try {
    const filter = req.query.includeInactive === "true" ? {} : { isActive: true };
    const categories = await Category.find(filter).sort({ name: 1 }).lean();
    res.status(200).json({ success: true, data: categories.map(formatCategory) });
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const category = await Category.findById(req.params.id).lean();
    if (!category) {
      return next(new AppError("Category not found.", 404));
    }
    res.status(200).json({ success: true, data: formatCategory(category) });
  } catch (error) {
    handleCategoryError(error, next);
  }
});

router.post("/", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const { name, slug, description, isActive } = req.body || {};
    if (typeof name !== "string" || !name.trim()) {
      return next(new AppError("Category name is required.", 400));
    }

    const normalizedSlug =
      typeof slug === "string" && slug.trim() ? toSlug(slug) : toSlug(name);

    const category = await Category.create({
      name: name.trim(),
      slug: normalizedSlug,
      ...(typeof description === "string" ? { description: description.trim() } : {}),
      ...(typeof isActive === "boolean" ? { isActive } : {}),
    });

    res.status(201).json({ success: true, data: formatCategory(category) });
  } catch (error) {
    handleCategoryError(error, next);
  }
});

router.patch("/:id", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const { name, slug, description, isActive } = req.body || {};
    const updates = {};
    if (typeof name === "string" && name.trim()) {
      updates.name = name.trim();
      if (slug === undefined) {
        updates.slug = toSlug(name);
      }
    }
    if (typeof slug === "string" && slug.trim()) {
      updates.slug = toSlug(slug);
    }
    if (typeof description === "string") {
      updates.description = description.trim();
    }
    if (typeof isActive === "boolean") {
      updates.isActive = isActive;
    }

    const category = await Category.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();
    if (!category) {
      return next(new AppError("Category not found.", 404));
    }

    res.status(200).json({ success: true, data: formatCategory(category) });
  } catch (error) {
    handleCategoryError(error, next);
  }
});

router.delete("/:id", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const category = await Category.findByIdAndDelete(req.params.id).lean();
    if (!category) {
      return next(new AppError("Category not found.", 404));
    }
    res.status(200).json({ success: true, data: { id: category._id.toString() } });
  } catch (error) {
    handleCategoryError(error, next);
  }
});

export default router;

