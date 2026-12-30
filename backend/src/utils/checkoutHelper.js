/**
 * Shared checkout, coupon, inventory, return-window, and order-creation helpers
 * used across COD, Razorpay, and Stripe order flows.
 */
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import AppError from "./AppError.js";
import Book from "../models/Book.js";
import Coupon from "../models/Coupon.js";
import Notification from "../models/Notification.js";
import Order from "../models/Order.js";
import User from "../models/User.js";
import { sendOrderNotificationEmail } from "./mailer.js";

export const FREE_SHIPPING_THRESHOLD = 4675;
export const STANDARD_SHIPPING_FEE = 466.57;
export const ESTIMATED_DELIVERY_DAYS = "3–5 business days";
export const RETURN_WINDOW_DAYS = 7;
export const DEFAULT_CARRIER = "BookNest Express";
export const CARRIERS = ["BookNest Express", "BlueDart", "Delhivery", "DTDC", "India Post", "Amazon Shipping"];
export const STATUS_LABELS = {
  pending: "Order pending confirmation",
  confirmed: "Order confirmed",
  processing: "Preparing your books",
  packed: "Packed and ready to dispatch",
  shipped: "Shipped — in transit",
  delivered: "Delivered",
  cancelled: "Order cancelled",
  returned: "Returned & refunded",
  return_requested: "Return requested",
  return_approved: "Return approved",
  return_rejected: "Return request rejected",
};
export const RETURN_REASONS = [
  "Damaged book or packaging",
  "Wrong item received",
  "Missing pages or print defect",
  "Not as described",
  "Changed my mind",
];

export function generateTrackingNumber() {
  return `TRK-${randomBytes(4).toString("hex").toUpperCase()}`;
}

export function addBusinessDays(startDate, days = 5) {
  const result = new Date(startDate);
  let added = 0;
  while (added < days) {
    result.setDate(result.getDate() + 1);
    const day = result.getDay();
    if (day !== 0 && day !== 6) {
      added += 1;
    }
  }
  return result;
}

export function buildFallbackTrackingEvents(order) {
  const events = [
    {
      status: "processing",
      label: "Order placed",
      location: "BookNest Fulfillment Center",
      note: "We received your order.",
      timestamp: order.createdAt || new Date(),
    },
  ];
  if (order.status && order.status !== "processing") {
    events.push({
      status: order.status,
      label: STATUS_LABELS[order.status] || order.status,
      location: "",
      note: "",
      timestamp: order.deliveredAt || order.updatedAt || order.createdAt || new Date(),
    });
  }
  return events;
}

/** Compute the return deadline date for delivered orders within the return window. */
export function getReturnDeadline(order) {
  if (order.status !== "delivered") return null;
  const baseDate = order.deliveredAt || order.updatedAt || order.createdAt;
  if (!baseDate) return null;
  const windowDays = order.returnWindowDays || RETURN_WINDOW_DAYS;
  return new Date(new Date(baseDate).getTime() + windowDays * 24 * 60 * 60 * 1000);
}

/** Check whether a delivered order has no active return request and is within the return window. */
export function isReturnEligible(order) {
  if (order.status !== "delivered") return false;
  if (order.returnRequest?.status && order.returnRequest.status !== "none") return false;
  const deadline = getReturnDeadline(order);
  return Boolean(deadline && deadline.getTime() >= Date.now());
}

/** Calculate the discount amount for either a flat or percentage coupon. */
export function calculateCouponDiscount(coupon, subtotal) {
  if (!coupon) return 0;
  if (coupon.discountType === "flat") {
    return Math.min(subtotal, Math.max(0, Number(coupon.flatAmount) || 0));
  }
  const percent = Number(coupon.percent) || 0;
  return Math.round(subtotal * percent) / 100;
}

/** Load an active coupon and verify expiry, usage limits, and minimum order subtotal. */
export async function validateCouponForSubtotal(rawCode, subtotal) {
  const code = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
  if (!code) return null;

  const coupon = await Coupon.findOne({ code, active: true });
  if (!coupon) {
    throw new AppError("The coupon is not valid or active.", 409);
  }
  if (coupon.expiresAt && new Date(coupon.expiresAt) <= new Date()) {
    throw new AppError("This coupon has expired.", 409);
  }
  if (coupon.usageLimit !== null && coupon.usageLimit !== undefined && coupon.usageCount >= coupon.usageLimit) {
    throw new AppError("This coupon has reached its usage limit.", 409);
  }
  if (subtotal !== undefined && coupon.minOrderAmount > 0 && subtotal < coupon.minOrderAmount) {
    throw new AppError(`Minimum order amount of ${coupon.minOrderAmount} is required for this coupon.`, 400);
  }

  return coupon;
}

/** Validate customer name, email, phone, and shipping address fields. */
export function validateCustomerInput(customer) {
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
    customer.address.trim().length > 250
  ) {
    throw new AppError("Enter valid delivery details (name, email, phone, and address).", 400);
  }
}

/** Validate cart items against MongoDB books/stock and compute subtotal, shipping, discount, and total. */
export async function buildCheckoutSummary({ customer, items, couponCode = "" }) {
  validateCustomerInput(customer);

  if (!Array.isArray(items) || items.length < 1 || items.length > 50) {
    throw new AppError("Enter delivery details and at least one book.", 400);
  }

  const quantities = new Map();
  for (const item of items) {
    const rawId = item?.id || item?.bookId;
    if (
      !item ||
      typeof rawId !== "string" ||
      !mongoose.isValidObjectId(rawId) ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1
    ) {
      throw new AppError("Order items must include a valid book and quantity.", 400);
    }
    const bookId = rawId.toLowerCase();
    const nextQuantity = (quantities.get(bookId) || 0) + item.quantity;
    if (nextQuantity > 10) {
      throw new AppError("A maximum of 10 copies of a book can be ordered.", 400);
    }
    quantities.set(bookId, nextQuantity);
  }

  const books = await Book.find({ _id: { $in: [...quantities.keys()] } }).lean();
  const booksById = new Map(books.map((book) => [book._id.toString(), book]));
  if (booksById.size !== quantities.size) {
    throw new AppError("One or more books are no longer available.", 409);
  }

  const orderItems = [...quantities.entries()].map(([id, quantity]) => {
    const book = booksById.get(id);
    if (book.stock < quantity) {
      throw new AppError(`${book.title} does not have enough stock.`, 409);
    }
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
  const shipping = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;
  const coupon = await validateCouponForSubtotal(couponCode, subtotal);
  const discount = calculateCouponDiscount(coupon, subtotal);
  const total = Math.max(0, Math.round((subtotal + shipping - discount) * 100) / 100);

  return {
    orderItems,
    subtotal,
    shipping,
    discount,
    total,
    coupon,
  };
}

/** Atomically decrement stock for each ordered book, rolling back on any shortfall. */
export async function decrementInventory(orderItems) {
  const decremented = [];
  try {
    for (const item of orderItems) {
      const updated = await Book.findOneAndUpdate(
        { _id: item.bookId, stock: { $gte: item.quantity } },
        { $inc: { stock: -item.quantity } },
        { new: true }
      ).select("_id");
      if (!updated) {
        throw new AppError(`${item.title} no longer has enough stock.`, 409);
      }
      decremented.push(item);
    }
    return decremented;
  } catch (error) {
    await restoreInventory(decremented);
    throw error;
  }
}

/** Restore book stock quantities when an order is cancelled or rolled back. */
export async function restoreInventory(orderItems) {
  for (const item of orderItems) {
    try {
      await Book.updateOne({ _id: item.bookId }, { $inc: { stock: item.quantity } });
    } catch (rollbackError) {
      console.error(`Stock restoration failed for ${item.title}: ${rollbackError.message}`);
    }
  }
}

/** Format an Order document into the public API response shape. */
export function orderResponse(order) {
  const events =
    Array.isArray(order.trackingEvents) && order.trackingEvents.length > 0
      ? order.trackingEvents
          .map((event) => ({
            status: event.status,
            label: event.label,
            location: event.location || "",
            note: event.note || "",
            timestamp: event.timestamp,
          }))
          .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      : buildFallbackTrackingEvents(order).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  const estimatedDeliveryDate =
    order.estimatedDeliveryDate ||
    (order.createdAt ? addBusinessDays(order.createdAt, 5) : null);

  return {
    id: order._id.toString(),
    orderNumber: order.orderNumber,
    trackingNumber: order.trackingNumber || "",
    carrier: order.carrier || DEFAULT_CARRIER,
    estimatedDeliveryDate: estimatedDeliveryDate ? new Date(estimatedDeliveryDate).toISOString() : null,
    trackingEvents: events,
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
    razorpayOrderId: order.razorpayOrderId || "",
    stripeSessionId: order.stripeSessionId || "",
    paymentId: order.paymentId || "",
    deliveredAt: order.deliveredAt || null,
    returnWindowDays: order.returnWindowDays || RETURN_WINDOW_DAYS,
    returnDeadline: getReturnDeadline(order)?.toISOString() || null,
    returnEligible: isReturnEligible(order),
    returnRequest: {
      status: order.returnRequest?.status || "none",
      reason: order.returnRequest?.reason || "",
      note: order.returnRequest?.note || "",
      requestedAt: order.returnRequest?.requestedAt || null,
      resolvedAt: order.returnRequest?.resolvedAt || null,
      resolutionNote: order.returnRequest?.resolutionNote || "",
    },
    status: order.status,
    createdAt: order.createdAt,
  };
}

/** Decrement inventory, create an Order record, update coupon usage, clear cart, and notify customer. */
export async function createOrderWithInventory({
  userId,
  customer,
  items,
  couponCode = "",
  paymentMethod = "cod",
  paymentStatus = "pending",
  status = "processing",
  razorpayOrderId = "",
  stripeSessionId = "",
  paymentId = "",
  clearCart = false,
}) {
  const summary = await buildCheckoutSummary({ customer, items, couponCode });
  const decremented = await decrementInventory(summary.orderItems);

  try {
    const now = new Date();
    const orderNumber = `BN-${Date.now()}-${randomBytes(3).toString("hex").toUpperCase()}`;
    const trackingNumber = generateTrackingNumber();
    const estimatedDeliveryDate = addBusinessDays(now, 5);
    const initialEvent = {
      status,
      label: paymentStatus === "paid" ? "Order confirmed & payment received" : "Order placed (Cash on Delivery)",
      location: "BookNest Fulfillment Center",
      note: `Estimated delivery in ${ESTIMATED_DELIVERY_DAYS}.`,
      timestamp: now,
    };

    const order = await Order.create({
      orderNumber,
      trackingNumber,
      carrier: DEFAULT_CARRIER,
      estimatedDeliveryDate,
      trackingEvents: [initialEvent],
      customer: userId,
      customerName: customer.name.trim(),
      customerEmail: customer.email.trim().toLowerCase(),
      phone: customer.phone.trim(),
      address: customer.address.trim(),
      items: summary.orderItems,
      subtotal: summary.subtotal,
      shipping: summary.shipping,
      discount: summary.discount,
      total: summary.total,
      couponCode: summary.coupon?.code,
      paymentMethod,
      paymentStatus,
      razorpayOrderId,
      stripeSessionId,
      paymentId,
      status,
    });

    let notificationWarning = "";
    if (summary.coupon) {
      try {
        await Coupon.updateOne({ _id: summary.coupon._id }, { $inc: { usageCount: 1 } });
      } catch (couponError) {
        notificationWarning = "Order saved, but coupon usage could not be updated.";
        console.error(`Coupon usage update failed for ${order.orderNumber}: ${couponError.message}`);
      }
    }

    if (clearCart) {
      try {
        await User.updateOne({ _id: userId }, { $set: { cart: [] } });
      } catch (cartError) {
        console.error(`Cart clear failed for user ${userId}: ${cartError.message}`);
      }
    }

    let notification = null;
    try {
      notification = await Notification.create({
        user: userId,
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

    sendOrderNotificationEmail({
      to: order.customerEmail,
      subject: `BookNest Order Confirmation — ${order.orderNumber}`,
      text: `Hi ${order.customerName}, your order ${order.orderNumber} (Total: INR ${order.total.toFixed(2)}) has been placed.`,
    }).catch(() => {});

    return {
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
    };
  } catch (error) {
    await restoreInventory(decremented);
    if (error.code === 11000) {
      if (razorpayOrderId) {
        const existing = await Order.findOne({ razorpayOrderId }).lean();
        if (existing) return { order: orderResponse(existing), notification: null, notificationWarning: "", duplicate: true };
      }
      if (stripeSessionId) {
        const existing = await Order.findOne({ stripeSessionId }).lean();
        if (existing) return { order: orderResponse(existing), notification: null, notificationWarning: "", duplicate: true };
      }
      throw new AppError("Could not create a unique order number. Please retry.", 503);
    }
    throw error;
  }
}

