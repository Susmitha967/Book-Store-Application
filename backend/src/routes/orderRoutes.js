import { randomBytes } from "node:crypto";
import { Router } from "express";
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import Book from "../models/Book.js";
import Coupon from "../models/Coupon.js";
import Notification from "../models/Notification.js";
import Order from "../models/Order.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();
const freeShippingThreshold = 4675;

function orderResponse(order) {
  return {
    id: order._id.toString(),
    orderNumber: order.orderNumber,
    customerName: order.customerName,
    customerEmail: order.customerEmail,
    phone: order.phone,
    address: order.address,
    items: order.items.map((item) => ({
      bookId: item.bookId.toString(),
      sellerId: item.sellerId?.toString() || null,
      title: item.title,
      author: item.author,
      isbn: item.isbn,
      price: item.price,
      quantity: item.quantity,
    })),
    subtotal: order.subtotal,
    shipping: order.shipping,
    discount: order.discount,
    total: order.total,
    couponCode: order.couponCode || "",
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    status: order.status,
    createdAt: order.createdAt,
  };
}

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

router.post("/cod", requireAuth, async (req, res, next) => {
  const decremented = [];
  try {
    const { customer, items, couponCode = "" } = req.body || {};
    if (
      !customer ||
      typeof customer.name !== "string" ||
      !customer.name.trim() ||
      typeof customer.email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim()) ||
      typeof customer.phone !== "string" ||
      customer.phone.trim().length < 7 ||
      customer.phone.trim().length > 20 ||
      typeof customer.address !== "string" ||
      !customer.address.trim() ||
      customer.address.trim().length > 250 ||
      !Array.isArray(items) ||
      items.length < 1 ||
      items.length > 50
    ) {
      return next(new AppError("Enter delivery details and at least one book.", 400));
    }

    const quantities = new Map();
    for (const item of items) {
      if (!item || typeof item.id !== "string" || !mongoose.isValidObjectId(item.id) || !Number.isInteger(item.quantity) || item.quantity < 1) {
        return next(new AppError("Order items must include a valid book and quantity.", 400));
      }
      const bookId = item.id.toLowerCase();
      const nextQuantity = (quantities.get(bookId) || 0) + item.quantity;
      if (nextQuantity > 10) return next(new AppError("A maximum of 10 copies of a book can be ordered.", 400));
      quantities.set(bookId, nextQuantity);
    }

    const books = await Book.find({ _id: { $in: [...quantities.keys()] } }).lean();
    const booksById = new Map(books.map((book) => [book._id.toString(), book]));
    if (booksById.size !== quantities.size) return next(new AppError("One or more books are no longer available.", 409));

    const orderItems = [...quantities.entries()].map(([id, quantity]) => {
      const book = booksById.get(id);
      if (book.stock < quantity) throw new AppError(`${book.title} does not have enough stock.`, 409);
      return {
        bookId: book._id,
        sellerId: book.seller || null,
        title: book.title,
        author: book.author,
        isbn: book.isbn,
        price: book.price,
        quantity,
      };
    });
    const subtotal = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const shipping = subtotal >= freeShippingThreshold ? 0 : 466.57;
    const normalizedCouponCode = typeof couponCode === "string" ? couponCode.trim().toUpperCase() : "";
    let coupon = null;
    if (normalizedCouponCode) {
      coupon = await Coupon.findOne({ code: normalizedCouponCode, active: true });
      if (!coupon) return next(new AppError("The coupon is no longer active.", 409));
    }
    const discount = coupon ? Math.round(subtotal * coupon.percent) / 100 : 0;
    const total = Math.max(0, subtotal + shipping - discount);

    for (const item of orderItems) {
      const updated = await Book.findOneAndUpdate(
        { _id: item.bookId, stock: { $gte: item.quantity } },
        { $inc: { stock: -item.quantity } },
        { new: true }
      ).select("_id");
      if (!updated) throw new AppError(`${item.title} no longer has enough stock.`, 409);
      decremented.push(item);
    }

    const order = await Order.create({
      orderNumber: `BN-${Date.now()}-${randomBytes(3).toString("hex").toUpperCase()}`,
      customer: req.user.id,
      customerName: customer.name.trim(),
      customerEmail: customer.email.trim().toLowerCase(),
      phone: customer.phone.trim(),
      address: customer.address.trim(),
      items: orderItems,
      subtotal,
      shipping,
      discount,
      total,
      couponCode: coupon?.code,
      paymentMethod: "cod",
    });
    let notificationWarning = "";
    if (coupon) {
      try {
        await Coupon.updateOne({ _id: coupon._id }, { $inc: { usageCount: 1 } });
      } catch (couponError) {
        notificationWarning = "Order saved, but coupon usage could not be updated.";
        console.error(`Coupon usage update failed for ${order.orderNumber}: ${couponError.message}`);
      }
    }
    let notification = null;
    try {
      notification = await Notification.create({
        user: req.user.id,
        type: "order",
        title: "Order placed",
        message: `Order ${order.orderNumber} is confirmed and being prepared.`,
        relatedId: order._id,
      });
    } catch (notificationError) {
      notificationWarning = notificationWarning
        ? `${notificationWarning} Its notification could not be created.`
        : "Order saved, but its notification could not be created.";
      console.error(`Notification creation failed for ${order.orderNumber}: ${notificationError.message}`);
    }

    res.status(201).json({
      success: true,
      data: {
        order: orderResponse(order),
        notification: notification
          ? {
              id: notification._id.toString(),
              type: notification.type,
              title: notification.title,
              message: notification.message,
              readAt: notification.readAt,
              createdAt: notification.createdAt,
            }
          : null,
        notificationWarning,
      },
    });
  } catch (error) {
    for (const item of decremented) {
      try {
        await Book.updateOne({ _id: item.bookId }, { $inc: { stock: item.quantity } });
      } catch (rollbackError) {
        console.error(`Stock rollback failed for ${item.title}: ${rollbackError.message}`);
      }
    }
    if (error instanceof AppError) return next(error);
    if (error.code === 11000) return next(new AppError("Could not create a unique order number. Please retry.", 503));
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
    const statuses = ["processing", "shipped", "delivered", "cancelled"];
    if (!mongoose.isValidObjectId(req.params.id) || !statuses.includes(req.body?.status)) {
      return next(new AppError("Choose a valid order status.", 400));
    }
    const order = await Order.findByIdAndUpdate(
      req.params.id,
      { $set: { status: req.body.status } },
      { new: true, runValidators: true }
    );
    if (!order) return next(new AppError("Order not found.", 404));
    let notificationWarning = "";
    try {
      await Notification.create({
        user: order.customer,
        type: "order",
        title: "Order update",
        message: `Order ${order.orderNumber} is now ${order.status}.`,
        relatedId: order._id,
      });
    } catch (notificationError) {
      notificationWarning = "Order updated, but its notification could not be created.";
      console.error(`Notification creation failed for ${order.orderNumber}: ${notificationError.message}`);
    }
    res.status(200).json({ success: true, data: { order: orderResponse(order), notificationWarning } });
  } catch (error) {
    next(error);
  }
});

export default router;
