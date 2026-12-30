/**
 * In-app user notification feed routes (list recent, mark single/all as read).
 */
import { Router } from "express";
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import Notification from "../models/Notification.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

// List up to 50 most recent notifications for the signed-in user
router.get("/mine", async (req, res, next) => {
  try {
    const notifications = await Notification.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(50).lean();
    res.status(200).json({
      success: true,
      data: notifications.map((notification) => ({
        id: notification._id.toString(),
        type: notification.type,
        title: notification.title,
        message: notification.message,
        readAt: notification.readAt,
        createdAt: notification.createdAt,
      })),
    });
  } catch (error) {
    next(error);
  }
});

// Mark all unread notifications as read
router.patch("/read-all", async (req, res, next) => {
  try {
    await Notification.updateMany({ user: req.user.id, readAt: null }, { $set: { readAt: new Date() } });
    res.status(200).json({ success: true });
  } catch (error) {
    next(error);
  }
});

// Mark a single notification as read
router.patch("/:id/read", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError("Notification not found.", 404));
    }
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, user: req.user.id },
      { $set: { readAt: new Date() } },
      { new: true }
    ).lean();
    if (!notification) return next(new AppError("Notification not found.", 404));
    res.status(200).json({ success: true, data: { id: notification._id.toString(), readAt: notification.readAt } });
  } catch (error) {
    next(error);
  }
});

export default router;
