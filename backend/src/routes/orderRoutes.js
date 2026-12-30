/**
 * Order lifecycle routes: shipping/return policy, customer/seller history, COD checkout,
 * PDF invoice generation, cancellations, return requests, and admin status management.
 */
import { Router } from "express";
import mongoose from "mongoose";
import PDFDocument from "pdfkit";
import AppError from "../utils/AppError.js";
import Notification from "../models/Notification.js";
import Order from "../models/Order.js";
import { optionalAuth, requireAuth, requireRole } from "../middleware/auth.js";
import {
  buildFallbackTrackingEvents,
  CARRIERS,
  createOrderWithInventory,
  DEFAULT_CARRIER,
  ESTIMATED_DELIVERY_DAYS,
  FREE_SHIPPING_THRESHOLD,
  isReturnEligible,
  orderResponse,
  restoreInventory,
  RETURN_REASONS,
  RETURN_WINDOW_DAYS,
  STANDARD_SHIPPING_FEE,
  STATUS_LABELS,
} from "../utils/checkoutHelper.js";
import { sendOrderNotificationEmail } from "../utils/mailer.js";

const router = Router();
const VALID_STATUSES = ["pending", "confirmed", "processing", "packed", "shipped", "delivered", "cancelled", "returned"];
const CANCELLABLE_STATUSES = ["pending", "confirmed", "processing"];

function appendOrderEvent(order, { status, label, location = "", note = "" }) {
  if (!Array.isArray(order.trackingEvents)) {
    order.trackingEvents = buildFallbackTrackingEvents(order);
  }
  order.trackingEvents.push({
    status: String(status || order.status).trim().slice(0, 40),
    label: String(label || STATUS_LABELS[status] || status).trim().slice(0, 120),
    location: String(location || "").trim().slice(0, 120),
    note: String(note || "").trim().slice(0, 300),
    timestamp: new Date(),
  });
}

// Expose public delivery thresholds and return window policy for the storefront
router.get("/policy", (_req, res) => {
  res.status(200).json({
    success: true,
    data: {
      freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
      standardShippingFee: STANDARD_SHIPPING_FEE,
      estimatedDeliveryDays: ESTIMATED_DELIVERY_DAYS,
      returnWindowDays: RETURN_WINDOW_DAYS,
      returnReasons: RETURN_REASONS,
      carriers: CARRIERS,
    },
  });
});

// Public or authenticated tracking lookup by order number or tracking ID
router.get("/track/:reference", optionalAuth, async (req, res, next) => {
  try {
    const rawRef = typeof req.params.reference === "string" ? req.params.reference.trim().toUpperCase() : "";
    if (!rawRef || rawRef.length < 4 || rawRef.length > 64) {
      return next(new AppError("Enter a valid order number (BN-...) or tracking ID (TRK-...).", 400));
    }

    const order = await Order.findOne({
      $or: [{ orderNumber: rawRef }, { trackingNumber: rawRef }],
    }).lean();

    if (!order) {
      return next(new AppError("No order found with that order number or tracking ID.", 404));
    }

    const isAuthorizedFull =
      Boolean(req.user) &&
      (req.user.role === "admin" || order.customer.toString() === req.user.id);

    const formatted = orderResponse(order);

    if (isAuthorizedFull) {
      return res.status(200).json({
        success: true,
        data: {
          tracking: formatted,
          fullAccess: true,
        },
      });
    }

    // Privacy-safe public tracking summary (no PII)
    return res.status(200).json({
      success: true,
      data: {
        tracking: {
          orderNumber: formatted.orderNumber,
          trackingNumber: formatted.trackingNumber,
          carrier: formatted.carrier,
          status: formatted.status,
          estimatedDeliveryDate: formatted.estimatedDeliveryDate,
          deliveredAt: formatted.deliveredAt,
          createdAt: formatted.createdAt,
          itemCount: formatted.items.reduce((sum, item) => sum + item.quantity, 0),
          returnEligible: formatted.returnEligible,
          returnRequest: { status: formatted.returnRequest.status },
          trackingEvents: formatted.trackingEvents,
        },
        fullAccess: false,
      },
    });
  } catch (error) {
    next(error);
  }
});

// List orders for the signed-in customer or matching line-items for a seller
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

// Fetch details for a single order (accessible to owner, involved seller, or admin)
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

// Generate and stream a downloadable PDF tax invoice for an order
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
    if (order.paymentId) {
      doc.text(`Payment Reference: ${order.paymentId}`);
    }
    doc.text(`Order Status: ${order.status}`);
    if (order.trackingNumber) {
      doc.text(`Tracking Number: ${order.trackingNumber} (${order.carrier || DEFAULT_CARRIER})`);
    }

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

    doc.moveDown(1.5);
    doc.fontSize(9).fillColor("#555555");
    doc.text(`Delivery Policy: Standard delivery is INR ${STANDARD_SHIPPING_FEE.toFixed(2)} (Free on orders of INR ${FREE_SHIPPING_THRESHOLD.toFixed(2)} or more). Estimated delivery: ${ESTIMATED_DELIVERY_DAYS}.`);
    doc.text(`Return Policy: Eligible for return within ${order.returnWindowDays || RETURN_WINDOW_DAYS} days of delivery if you are not satisfied with your order.`);

    doc.end();
  } catch (error) {
    next(error);
  }
});

// Place a Cash on Delivery order with atomic inventory decrement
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

// Cancel an early-stage order and restore book stock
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
    appendOrderEvent(order, {
      status: "cancelled",
      label: STATUS_LABELS.cancelled,
      note: req.user.role === "admin" ? "Cancelled by store administrator." : "Cancelled by customer.",
    });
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

// Submit a post-delivery return request within the eligible return window
router.post("/:id/return", requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError("Invalid order ID.", 400));
    }

    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 500) : "";

    if (!reason || reason.length > 120) {
      return next(new AppError("Please select a valid reason for the return.", 400));
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return next(new AppError("Order not found.", 404));
    }

    if (order.customer.toString() !== req.user.id) {
      return next(new AppError("You do not have permission to request a return for this order.", 403));
    }

    if (order.status !== "delivered") {
      return next(new AppError("Returns can only be requested after the order has been delivered.", 409));
    }

    if (order.returnRequest?.status && order.returnRequest.status !== "none") {
      return next(new AppError(`A return request already exists for this order (${order.returnRequest.status}).`, 409));
    }

    if (!isReturnEligible(order)) {
      const windowDays = order.returnWindowDays || RETURN_WINDOW_DAYS;
      return next(new AppError(`The ${windowDays}-day return window for this order has expired.`, 409));
    }

    order.returnRequest = {
      status: "requested",
      reason,
      note,
      requestedAt: new Date(),
      resolvedAt: null,
      resolutionNote: "",
    };
    appendOrderEvent(order, {
      status: "return_requested",
      label: STATUS_LABELS.return_requested,
      note: reason,
    });
    await order.save();

    Notification.create({
      user: order.customer,
      type: "order",
      title: "Return requested",
      message: `Your return request for order ${order.orderNumber} has been submitted (${reason}).`,
      relatedId: order._id,
    }).catch(() => {});

    sendOrderNotificationEmail({
      to: order.customerEmail,
      subject: `BookNest Return Request Received — ${order.orderNumber}`,
      text: `Hi ${order.customerName}, we received your return request for order ${order.orderNumber}. Reason: ${reason}. Our team will review it shortly.`,
    }).catch(() => {});

    res.status(200).json({ success: true, data: { order: orderResponse(order) } });
  } catch (error) {
    next(error);
  }
});

// Admin review of a return request (approve, reject, or complete with stock/refund update)
router.patch("/:id/return", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError("Invalid order ID.", 400));
    }

    const action = typeof req.body?.action === "string" ? req.body.action.trim() : "";
    const resolutionNote = typeof req.body?.resolutionNote === "string" ? req.body.resolutionNote.trim().slice(0, 500) : "";

    if (!["approve", "reject", "complete"].includes(action)) {
      return next(new AppError("Action must be approve, reject, or complete.", 400));
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return next(new AppError("Order not found.", 404));
    }

    if (!order.returnRequest || !["requested", "approved"].includes(order.returnRequest.status)) {
      return next(new AppError("This order does not have an active return request to review.", 409));
    }

    const now = new Date();
    let message = "";

    if (action === "approve") {
      order.returnRequest.status = "approved";
      order.returnRequest.resolvedAt = now;
      order.returnRequest.resolutionNote = resolutionNote;
      appendOrderEvent(order, {
        status: "return_approved",
        label: STATUS_LABELS.return_approved,
        note: resolutionNote || "Return approved — pickup details will follow.",
      });
      message = `Your return request for order ${order.orderNumber} was approved. Pickup details will follow.`;
    } else if (action === "reject") {
      order.returnRequest.status = "rejected";
      order.returnRequest.resolvedAt = now;
      order.returnRequest.resolutionNote = resolutionNote;
      appendOrderEvent(order, {
        status: "return_rejected",
        label: STATUS_LABELS.return_rejected,
        note: resolutionNote,
      });
      message = `Your return request for order ${order.orderNumber} was not approved.${resolutionNote ? ` Note: ${resolutionNote}` : ""}`;
    } else if (action === "complete") {
      order.returnRequest.status = "completed";
      order.returnRequest.resolvedAt = now;
      order.returnRequest.resolutionNote = resolutionNote;
      const wasReturned = order.status === "returned";
      order.status = "returned";
      if (order.paymentStatus === "paid") {
        order.paymentStatus = "refunded";
      }
      appendOrderEvent(order, {
        status: "returned",
        label: STATUS_LABELS.returned,
        note: resolutionNote || (order.paymentStatus === "refunded" ? "Item received and refunded." : "Item received back."),
      });
      await order.save();
      if (!wasReturned) {
        await restoreInventory(order.items);
      }
      message = `Return completed for order ${order.orderNumber}.${order.paymentStatus === "refunded" ? " Your refund has been marked as refunded." : ""}`;

      Notification.create({
        user: order.customer,
        type: "order",
        title: "Return completed",
        message,
        relatedId: order._id,
      }).catch(() => {});

      sendOrderNotificationEmail({
        to: order.customerEmail,
        subject: `BookNest Return Completed — ${order.orderNumber}`,
        text: `Hi ${order.customerName}, ${message}`,
      }).catch(() => {});

      return res.status(200).json({ success: true, data: { order: orderResponse(order) } });
    }

    await order.save();

    Notification.create({
      user: order.customer,
      type: "order",
      title: `Return ${order.returnRequest.status}`,
      message,
      relatedId: order._id,
    }).catch(() => {});

    sendOrderNotificationEmail({
      to: order.customerEmail,
      subject: `BookNest Return Update — ${order.orderNumber}`,
      text: `Hi ${order.customerName}, ${message}`,
    }).catch(() => {});

    res.status(200).json({ success: true, data: { order: orderResponse(order) } });
  } catch (error) {
    next(error);
  }
});

// List all orders across the store (admin only)
router.get("/", requireAuth, requireRole("admin"), async (_req, res, next) => {
  try {
    const orders = await Order.find().sort({ createdAt: -1 }).lean();
    res.status(200).json({ success: true, data: orders.map(orderResponse) });
  } catch (error) {
    next(error);
  }
});

// Add a delivery tracking checkpoint and optionally update carrier, tracking number, ETA, or status
router.post("/:id/tracking", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError("Invalid order ID.", 400));
    }

    const order = await Order.findById(req.params.id);
    if (!order) return next(new AppError("Order not found.", 404));

    const {
      carrier,
      trackingNumber,
      estimatedDeliveryDate,
      label,
      location = "",
      note = "",
      status,
    } = req.body || {};

    if (typeof carrier === "string" && carrier.trim()) {
      order.carrier = carrier.trim().slice(0, 80);
    }
    if (typeof trackingNumber === "string" && trackingNumber.trim()) {
      order.trackingNumber = trackingNumber.trim().toUpperCase().slice(0, 64);
    }
    if (estimatedDeliveryDate) {
      const parsedDate = new Date(estimatedDeliveryDate);
      if (Number.isNaN(parsedDate.getTime())) {
        return next(new AppError("Estimated delivery date is invalid.", 400));
      }
      order.estimatedDeliveryDate = parsedDate;
    }

    const nextStatus = status && VALID_STATUSES.includes(status) ? status : order.status;
    if (status && VALID_STATUSES.includes(status)) {
      order.status = status;
      if (status === "delivered" && !order.deliveredAt) {
        order.deliveredAt = new Date();
      }
    }

    const eventLabel = typeof label === "string" && label.trim()
      ? label.trim()
      : STATUS_LABELS[nextStatus] || "Delivery update";

    appendOrderEvent(order, {
      status: nextStatus,
      label: eventLabel,
      location,
      note,
    });

    await order.save();

    Notification.create({
      user: order.customer,
      type: "order",
      title: "Delivery update",
      message: `${order.orderNumber}: ${eventLabel}${location ? ` (${location})` : ""}.`,
      relatedId: order._id,
    }).catch(() => {});

    sendOrderNotificationEmail({
      to: order.customerEmail,
      subject: `BookNest Tracking Update — ${order.orderNumber}`,
      text: `Hi ${order.customerName}, ${eventLabel}${location ? ` at ${location}` : ""}${note ? `. ${note}` : ""}. Tracking ID: ${order.trackingNumber || order.orderNumber}.`,
    }).catch(() => {});

    res.status(200).json({ success: true, data: { order: orderResponse(order) } });
  } catch (error) {
    if (error.code === 11000) {
      return next(new AppError("That tracking number is already assigned to another order.", 409));
    }
    next(error);
  }
});

// Update order fulfillment status, record deliveredAt, restore stock on cancel/return, and notify
router.patch("/:id/status", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id) || !VALID_STATUSES.includes(req.body?.status)) {
      return next(new AppError("Choose a valid order status.", 400));
    }

    const existing = await Order.findById(req.params.id);
    if (!existing) return next(new AppError("Order not found.", 404));

    const previousStatus = existing.status;
    existing.status = req.body.status;
    if (typeof req.body.carrier === "string" && req.body.carrier.trim()) {
      existing.carrier = req.body.carrier.trim().slice(0, 80);
    }
    if (typeof req.body.trackingNumber === "string" && req.body.trackingNumber.trim()) {
      existing.trackingNumber = req.body.trackingNumber.trim().toUpperCase().slice(0, 64);
    }
    if (req.body.estimatedDeliveryDate) {
      const parsedDate = new Date(req.body.estimatedDeliveryDate);
      if (!Number.isNaN(parsedDate.getTime())) {
        existing.estimatedDeliveryDate = parsedDate;
      }
    }
    if (req.body.status === "delivered" && !existing.deliveredAt) {
      existing.deliveredAt = new Date();
    }
    if ((req.body.status === "cancelled" || req.body.status === "returned") && existing.paymentStatus === "paid") {
      existing.paymentStatus = "refunded";
    }

    const location = typeof req.body.location === "string" ? req.body.location.trim() : "";
    const note = typeof req.body.note === "string" ? req.body.note.trim() : "";
    if (previousStatus !== existing.status || location || note) {
      appendOrderEvent(existing, {
        status: existing.status,
        label: STATUS_LABELS[existing.status] || existing.status,
        location,
        note,
      });
    }

    await existing.save();

    if (previousStatus !== req.body.status && (req.body.status === "cancelled" || req.body.status === "returned") && !["cancelled", "returned"].includes(previousStatus)) {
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
