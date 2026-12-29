import { Router } from "express";
import mongoose from "mongoose";
import PDFDocument from "pdfkit";
import AppError from "../utils/AppError.js";
import Notification from "../models/Notification.js";
import Order from "../models/Order.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  createOrderWithInventory,
  orderResponse,
  restoreInventory,
} from "../utils/checkoutHelper.js";
import { sendOrderNotificationEmail } from "../utils/mailer.js";

const router = Router();
const VALID_STATUSES = ["pending", "confirmed", "processing", "packed", "shipped", "delivered", "cancelled"];
const CANCELLABLE_STATUSES = ["pending", "confirmed", "processing"];

router.get("/mine", requireAuth, async (req, res, next) => {
  try {
    if (req.user.role === "seller") {
      const orders = await Order.find({ "items.sellerId": req.user.id }).sort({ createdAt: -1 }).lean();
      res.status(200).json({
        success: true,
        data: orders.map((order) => {
          const items = order.items.filter((item) => item.sellerId?.toString() === req.user.id);
          const sellerSubtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
          return {
            id: order._id.toString(),
            orderNumber: order.orderNumber,
            items: items.map((item) => ({
              bookId: item.bookId.toString(),
              title: item.title,
              author: item.author,
              isbn: item.isbn,
              price: item.price,
              quantity: item.quantity,
            })),
            subtotal: sellerSubtotal,
            total: sellerSubtotal,
            status: order.status,
            createdAt: order.createdAt,
            paymentMethod: order.paymentMethod,
            paymentStatus: order.paymentStatus,
          };
        }),
      });
      return;
    }
    const orders = await Order.find({ customer: req.user.id }).sort({ createdAt: -1 }).lean();
    res.status(200).json({ success: true, data: orders.map(orderResponse) });
  } catch (error) {
    next(error);
  }
});

router.get("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError("Invalid order ID.", 400));
    }

    const order = await Order.findById(req.params.id).lean();
    if (!order) {
      return next(new AppError("Order not found.", 404));
    }

    const isOwner = order.customer.toString() === req.user.id;
    const isSeller =
      req.user.role === "seller" &&
      order.items.some((item) => item.sellerId?.toString() === req.user.id);
    const isAdmin = req.user.role === "admin";

    if (!isOwner && !isSeller && !isAdmin) {
      return next(new AppError("You do not have permission to view this order.", 403));
    }

    res.status(200).json({ success: true, data: { order: orderResponse(order) } });
  } catch (error) {
    next(error);
  }
});

router.get("/:id/invoice", requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError("Invalid order ID.", 400));
    }

    const order = await Order.findById(req.params.id).lean();
    if (!order) {
      return next(new AppError("Order not found.", 404));
    }

    const isOwner = order.customer.toString() === req.user.id;
    const isSeller =
      req.user.role === "seller" &&
      order.items.some((item) => item.sellerId?.toString() === req.user.id);
    const isAdmin = req.user.role === "admin";

    if (!isOwner && !isSeller && !isAdmin) {
      return next(new AppError("You do not have permission to download this invoice.", 403));
    }

    const doc = new PDFDocument({ margin: 50, size: "A4" });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="invoice-${order.orderNumber}.pdf"`);
    doc.pipe(res);

    doc.fontSize(20).text("BookNest — Tax Invoice", { align: "left" });
    doc.moveDown(0.5);
    doc.fontSize(10).fillColor("#444444");
    doc.text(`Order Number: ${order.orderNumber}`);
    doc.text(`Order Date: ${new Date(order.createdAt).toLocaleDateString("en-IN")}`);
    doc.text(`Payment Method: ${order.paymentMethod.toUpperCase()} (${order.paymentStatus})`);
    doc.text(`Order Status: ${order.status}`);

    doc.moveDown(1);
    doc.fillColor("#000000").fontSize(12).text("Billing & Shipping Details");
    doc.fontSize(10).fillColor("#333333");
    doc.text(order.customerName);
    doc.text(order.customerEmail);
    doc.text(`Phone: ${order.phone}`);
    doc.text(order.address);

    doc.moveDown(1.2);
    doc.fillColor("#000000").fontSize(12).text("Order Items");
    doc.moveDown(0.4);

    doc.fontSize(10);
    for (const item of order.items) {
      const lineTotal = (item.price * item.quantity).toFixed(2);
      doc.text(
        `${item.title} (${item.author}) — ISBN: ${item.isbn} | Qty: ${item.quantity} x INR ${item.price.toFixed(2)} = INR ${lineTotal}`
      );
      doc.moveDown(0.25);
    }

    doc.moveDown(1);
    doc.fontSize(10).text(`Subtotal: INR ${order.subtotal.toFixed(2)}`, { align: "right" });
    doc.text(`Shipping: INR ${order.shipping.toFixed(2)}`, { align: "right" });
    if (order.discount > 0) {
      doc.text(
        `Discount${order.couponCode ? ` (${order.couponCode})` : ""}: -INR ${order.discount.toFixed(2)}`,
        { align: "right" }
      );
    }
    doc.moveDown(0.3);
    doc.fontSize(12).text(`Grand Total: INR ${order.total.toFixed(2)}`, { align: "right" });

    doc.end();
  } catch (error) {
    next(error);
  }
});

router.post("/cod", requireAuth, async (req, res, next) => {
  try {
    const { customer, items, couponCode = "", clearCart = false } = req.body || {};
    const result = await createOrderWithInventory({
      userId: req.user.id,
      customer,
      items,
      couponCode,
      paymentMethod: "cod",
      paymentStatus: "pending",
      status: "processing",
      clearCart: clearCart === true,
    });

    res.status(201).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/cancel", requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError("Invalid order ID.", 400));
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return next(new AppError("Order not found.", 404));
    }

    if (order.customer.toString() !== req.user.id && req.user.role !== "admin") {
      return next(new AppError("You do not have permission to cancel this order.", 403));
    }

    if (order.status === "cancelled") {
      return next(new AppError("Order is already cancelled.", 409));
    }

    if (!CANCELLABLE_STATUSES.includes(order.status)) {
      return next(new AppError(`Order cannot be cancelled once it is ${order.status}.`, 409));
    }

    order.status = "cancelled";
    if (order.paymentStatus === "paid") {
      order.paymentStatus = "refunded";
    }
    await order.save();
    await restoreInventory(order.items);

    try {
      await Notification.create({
        user: order.customer,
        type: "order",
        title: "Order cancelled",
        message: `Order ${order.orderNumber} has been cancelled and stock has been restored.`,
        relatedId: order._id,
      });
    } catch (notificationError) {
      console.error(`Notification creation failed for ${order.orderNumber}: ${notificationError.message}`);
    }

    res.status(200).json({ success: true, data: { order: orderResponse(order) } });
  } catch (error) {
    next(error);
  }
});

router.get("/:id/invoice", requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError("Invalid order ID.", 400));
    }

    const order = await Order.findById(req.params.id).lean();
    if (!order) {
      return next(new AppError("Order not found.", 404));
    }

    const isOwner = order.customer.toString() === req.user.id;
    const isSeller =
      req.user.role === "seller" &&
      order.items.some((item) => item.sellerId?.toString() === req.user.id);
    const isAdmin = req.user.role === "admin";

    if (!isOwner && !isSeller && !isAdmin) {
      return next(new AppError("You do not have permission to download this invoice.", 403));
    }

    const doc = new PDFDocument({ margin: 50, size: "A4" });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="invoice-${order.orderNumber}.pdf"`);
    doc.pipe(res);

    doc.fontSize(20).text("BookNest — Tax Invoice", { align: "left" });
    doc.moveDown(0.5);
    doc.fontSize(10).fillColor("#444444");
    doc.text(`Order Number: ${order.orderNumber}`);
    doc.text(`Order Date: ${new Date(order.createdAt).toLocaleDateString("en-IN")}`);
    doc.text(`Payment Method: ${order.paymentMethod.toUpperCase()} (${order.paymentStatus})`);
    doc.text(`Order Status: ${order.status}`);

    doc.moveDown(1);
    doc.fillColor("#000000").fontSize(12).text("Billing & Shipping Details");
    doc.fontSize(10).fillColor("#333333");
    doc.text(order.customerName);
    doc.text(order.customerEmail);
    doc.text(`Phone: ${order.phone}`);
    doc.text(order.address);

    doc.moveDown(1.2);
    doc.fillColor("#000000").fontSize(12).text("Order Items");
    doc.moveDown(0.4);

    doc.fontSize(10);
    for (const item of order.items) {
      const lineTotal = (item.price * item.quantity).toFixed(2);
      doc.text(
        `${item.title} (${item.author}) — ISBN: ${item.isbn} | Qty: ${item.quantity} x INR ${item.price.toFixed(2)} = INR ${lineTotal}`
      );
      doc.moveDown(0.25);
    }

    doc.moveDown(1);
    doc.fontSize(10).text(`Subtotal: INR ${order.subtotal.toFixed(2)}`, { align: "right" });
    doc.text(`Shipping: INR ${order.shipping.toFixed(2)}`, { align: "right" });
    if (order.discount > 0) {
      doc.text(
        `Discount${order.couponCode ? ` (${order.couponCode})` : ""}: -INR ${order.discount.toFixed(2)}`,
        { align: "right" }
      );
    }
    doc.moveDown(0.3);
    doc.fontSize(12).text(`Grand Total: INR ${order.total.toFixed(2)}`, { align: "right" });

    doc.end();
  } catch (error) {
    next(error);
  }
});

router.get("/", requireAuth, requireRole("admin"), async (_req, res, next) => {
  try {
    const orders = await Order.find().sort({ createdAt: -1 }).lean();
    res.status(200).json({ success: true, data: orders.map(orderResponse) });
  } catch (error) {
    next(error);
  }
});

router.patch("/:id/status", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id) || !VALID_STATUSES.includes(req.body?.status)) {
      return next(new AppError("Choose a valid order status.", 400));
    }

    const existing = await Order.findById(req.params.id);
    if (!existing) return next(new AppError("Order not found.", 404));

    const previousStatus = existing.status;
    existing.status = req.body.status;
    if (req.body.status === "cancelled" && existing.paymentStatus === "paid") {
      existing.paymentStatus = "refunded";
    }
    await existing.save();

    if (previousStatus !== "cancelled" && existing.status === "cancelled") {
      await restoreInventory(existing.items);
    }

    let notificationWarning = "";
    try {
      await Notification.create({
        user: existing.customer,
        type: "order",
        title: "Order update",
        message: `Order ${existing.orderNumber} is now ${existing.status}.`,
        relatedId: existing._id,
      });
    } catch (notificationError) {
      notificationWarning = "Order updated, but its notification could not be created.";
      console.error(`Notification creation failed for ${existing.orderNumber}: ${notificationError.message}`);
    }

    sendOrderNotificationEmail({
      to: existing.customerEmail,
      subject: `BookNest Order Update — ${existing.orderNumber}`,
      text: `Hi ${existing.customerName}, your order ${existing.orderNumber} is now ${existing.status}.`,
    }).catch(() => {});

    res.status(200).json({ success: true, data: { order: orderResponse(existing), notificationWarning } });
  } catch (error) {
    next(error);
  }
});

export default router;
