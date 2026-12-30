/**
 * Seller onboarding application routes: customer submission/status and admin review/approval.
 */
import { Router } from "express";
import AppError from "../utils/AppError.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();

// Fetch the signed-in customer's own seller application status
router.get("/mine", requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select("sellerApplication").lean();
    if (!user) {
      return next(new AppError("Account not found.", 404));
    }
    res.status(200).json({ success: true, data: { application: user.sellerApplication || null } });
  } catch (error) {
    next(error);
  }
});

// Submit a new seller application (customers only)
router.post("/", requireAuth, async (req, res, next) => {
  try {
    if (req.user.role !== "customer") {
      return next(new AppError("Only customer accounts can apply to become a seller.", 403));
    }

    const { shopName, message = "" } = req.body || {};
    if (
      typeof shopName !== "string" ||
      !shopName.trim() ||
      shopName.trim().length > 100 ||
      typeof message !== "string" ||
      message.trim().length > 1000
    ) {
      return next(new AppError("Enter a shop name and an optional message of up to 1000 characters.", 400));
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return next(new AppError("Account not found.", 404));
    }
    if (["pending", "approved"].includes(user.sellerApplication?.status)) {
      return next(new AppError("You already have a pending or approved seller application.", 409));
    }

    user.sellerApplication = {
      shopName: shopName.trim(),
      message: message.trim(),
      status: "pending",
      submittedAt: new Date(),
    };
    await user.save();
    let notificationWarning = "";
    try {
      const admins = await User.find({ role: "admin" }).select("_id").lean();
      const notifications = [
        {
          user: user._id,
          type: "seller_application",
          title: "Seller application submitted",
          message: `Your application for ${user.sellerApplication.shopName} is waiting for review.`,
          relatedId: user._id,
        },
        ...admins.map((admin) => ({
          user: admin._id,
          type: "seller_application",
          title: "Seller application received",
          message: `${user.name} applied to sell as ${user.sellerApplication.shopName}.`,
          relatedId: user._id,
        })),
      ];
      await Notification.insertMany(notifications);
    } catch (notificationError) {
      notificationWarning = "Application saved, but its notification could not be created.";
      console.error(`Seller application notification creation failed for ${user.email}: ${notificationError.message}`);
    }
    res.status(201).json({ success: true, data: { application: user.sellerApplication, notificationWarning } });
  } catch (error) {
    next(error);
  }
});

// List all pending seller applications for admin review
router.get("/", requireAuth, requireRole("admin"), async (_req, res, next) => {
  try {
    const applicants = await User.find({ "sellerApplication.status": "pending" })
      .select("_id name email sellerApplication")
      .sort({ "sellerApplication.submittedAt": 1 })
      .lean();
    res.status(200).json({
      success: true,
      data: applicants.map((user) => ({
        userId: user._id.toString(),
        name: user.name,
        email: user.email,
        ...user.sellerApplication,
      })),
    });
  } catch (error) {
    next(error);
  }
});

// Approve or reject a pending seller application and notify the applicant
router.patch("/:userId/review", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const { decision } = req.body || {};
    if (!["approve", "reject"].includes(decision)) {
      return next(new AppError("Choose approve or reject for this application.", 400));
    }

    const approved = decision === "approve";
    const user = await User.findOneAndUpdate(
      { _id: req.params.userId, role: "customer", "sellerApplication.status": "pending" },
      {
        $set: {
          role: approved ? "seller" : "customer",
          "sellerApplication.status": approved ? "approved" : "rejected",
          "sellerApplication.reviewedAt": new Date(),
          "sellerApplication.reviewedBy": req.user.id,
        },
      },
      { new: true, runValidators: true }
    ).select("_id name email role sellerApplication").lean();

    if (!user) {
      const existing = await User.findById(req.params.userId).select("_id").lean();
      return next(new AppError(existing ? "This application is no longer pending." : "Account not found.", existing ? 409 : 404));
    }

    let notificationWarning = "";
    try {
      await Notification.create({
        user: user._id,
        type: "seller_application",
        title: approved ? "Seller application approved" : "Seller application update",
        message: approved
          ? `Your seller application for ${user.sellerApplication.shopName} was approved.`
          : `Your seller application for ${user.sellerApplication.shopName} was not approved. You can update it and apply again.`,
        relatedId: user._id,
      });
    } catch (notificationError) {
      notificationWarning = "Application reviewed, but its notification could not be created.";
      console.error(`Seller review notification creation failed for ${user.email}: ${notificationError.message}`);
    }

    res.status(200).json({
      success: true,
      data: {
        user: { id: user._id.toString(), name: user.name, email: user.email, role: user.role },
        application: user.sellerApplication,
        notificationWarning,
      },
    });
  } catch (error) {
    if (error.name === "CastError") {
      return next(new AppError("Account not found.", 404));
    }
    next(error);
  }
});

export default router;
