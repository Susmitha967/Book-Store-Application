/**
 * Online payment routes for Razorpay and Stripe: public config, order/session creation,
 * client return verification, and signed webhook handlers with idempotent order fulfillment.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import env from "../config/env.js";
import AppError from "../utils/AppError.js";
import Notification from "../models/Notification.js";
import Order from "../models/Order.js";
import PendingPayment from "../models/PendingPayment.js";
import { requireAuth } from "../middleware/auth.js";
import {
  buildCheckoutSummary,
  createOrderWithInventory,
  orderResponse,
} from "../utils/checkoutHelper.js";
import { sendOrderNotificationEmail } from "../utils/mailer.js";

const router = Router();
const STRIPE_TOLERANCE_SECONDS = 300;

/** Constant-time comparison for hexadecimal HMAC signatures. */
function safeCompareHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

/** Resolve the allowed frontend base URL for Stripe success/cancel redirects. */
function getPrimaryClientUrl(req) {
  const configured = env.clientUrl
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  const requestOrigin = typeof req.headers.origin === "string" ? req.headers.origin.replace(/\/+$/, "") : "";
  if (requestOrigin && configured.includes(requestOrigin)) {
    return requestOrigin;
  }
  return configured[0] || "http://localhost:5173";
}

/** Normalize cart item objects into { id, quantity } entries for PendingPayment. */
function normalizePendingItems(items) {
  return items.map((item) => ({
    id: String(item?.id || item?.bookId).trim(),
    quantity: Number(item?.quantity),
  }));
}

/** Verify Stripe's timestamped HMAC-SHA256 webhook signature header. */
function verifyStripeWebhookSignature(rawBody, signatureHeader, webhookSecret) {
  if (typeof signatureHeader !== "string" || !rawBody || !webhookSecret) return false;
  const parts = signatureHeader.split(",").map((part) => part.trim());
  let timestamp = "";
  const signatures = [];

  for (const part of parts) {
    const eqIndex = part.indexOf("=");
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex);
    const value = part.slice(eqIndex + 1);
    if (key === "t") timestamp = value;
    if (key === "v1" && value) signatures.push(value);
  }

  const tsNumber = Number.parseInt(timestamp, 10);
  if (!Number.isFinite(tsNumber) || signatures.length === 0) return false;

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - tsNumber) > STRIPE_TOLERANCE_SECONDS) return false;

  const signedPayload = `${timestamp}.${rawBody.toString("utf8")}`;
  const expected = createHmac("sha256", webhookSecret).update(signedPayload).digest("hex");

  return signatures.some((sig) => safeCompareHex(expected, sig));
}

/** Create an in-app payment notification and send a confirmation/failure email. */
async function notifyPaymentEvent(order, { title, message, subject, text }) {
  Notification.create({
    user: order.customer,
    type: "payment",
    title,
    message,
    relatedId: order._id,
  }).catch(() => {});

  sendOrderNotificationEmail({
    to: order.customerEmail,
    subject,
    text,
  }).catch(() => {});
}

/** Fulfill a PendingPayment idempotently by creating the Order or returning an existing one. */
async function fulfillPendingPayment({ pending, paymentId, fallbackBody = {} }) {
  const providerField = pending.provider === "stripe" ? "stripeSessionId" : "razorpayOrderId";
  const existingOrder = await Order.findOne({ [providerField]: pending.providerOrderId }).lean();
  if (existingOrder) {
    await PendingPayment.updateOne(
      { _id: pending._id },
      { $set: { status: "completed", order: existingOrder._id } }
    );
    return {
      order: orderResponse(existingOrder),
      notification: null,
      notificationWarning: "",
      duplicate: true,
    };
  }

  const customer = pending.customer || fallbackBody.customer;
  const items = pending.items?.length ? pending.items : fallbackBody.items;
  const couponCode = pending.couponCode ?? fallbackBody.couponCode ?? "";

  const result = await createOrderWithInventory({
    userId: pending.user,
    customer,
    items,
    couponCode,
    paymentMethod: pending.provider,
    paymentStatus: "paid",
    status: "confirmed",
    razorpayOrderId: pending.provider === "razorpay" ? pending.providerOrderId : "",
    stripeSessionId: pending.provider === "stripe" ? pending.providerOrderId : "",
    paymentId: paymentId || "",
    clearCart: pending.clearCart === true,
  });

  await PendingPayment.updateOne(
    { _id: pending._id },
    { $set: { status: "completed", order: result.order.id } }
  );

  return result;
}

// Expose available payment methods and public keys/modes to the frontend checkout UI
router.get("/config", (_req, res) => {
  const razorpayConfigured = Boolean(env.razorpayKeyId && env.razorpayKeySecret);
  const stripeConfigured = Boolean(env.stripeSecretKey);

  res.status(200).json({
    success: true,
    data: {
      currency: "INR",
      methods: {
        cod: {
          enabled: true,
          mode: "live",
        },
        razorpay: {
          enabled: razorpayConfigured,
          mode: razorpayConfigured
            ? env.razorpayKeyId.startsWith("rzp_test_")
              ? "test"
              : "live"
            : "unconfigured",
          keyId: razorpayConfigured ? env.razorpayKeyId : "",
        },
        stripe: {
          enabled: stripeConfigured,
          mode: stripeConfigured
            ? env.stripeSecretKey.startsWith("sk_test_")
              ? "test"
              : "live"
            : "unconfigured",
          publishableKey: stripeConfigured ? env.stripePublishableKey : "",
        },
      },
    },
  });
});

// ==================== RAZORPAY ====================

// Create a Razorpay order and store a PendingPayment record before opening Razorpay Checkout
router.post("/razorpay/order", requireAuth, async (req, res, next) => {
  try {
    if (!env.razorpayKeyId || !env.razorpayKeySecret) {
      return next(
        new AppError(
          "Razorpay is not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to backend/.env to accept real online payments, or choose Cash on Delivery.",
          503
        )
      );
    }

    const { customer, items, couponCode = "", clearCart = false } = req.body || {};
    const summary = await buildCheckoutSummary({ customer, items, couponCode });
    const amountInPaise = Math.round(summary.total * 100);

    if (amountInPaise <= 0) {
      return next(new AppError("Order total must be greater than zero for online payment.", 400));
    }

    const sanitizedCustomer = {
      name: customer.name.trim(),
      email: customer.email.trim().toLowerCase(),
      phone: customer.phone.trim(),
      address: customer.address.trim(),
    };
    const pendingItems = normalizePendingItems(items);
    const normalizedCoupon = summary.coupon?.code || "";

    const authHeader = Buffer.from(`${env.razorpayKeyId}:${env.razorpayKeySecret}`).toString("base64");
    const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${authHeader}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountInPaise,
        currency: "INR",
        receipt: `bn_rcpt_${Date.now()}`,
      }),
    });

    const rzpData = await rzpRes.json();
    if (!rzpRes.ok) {
      return next(new AppError(rzpData?.error?.description || "Unable to initialize Razorpay order.", 502));
    }

    await PendingPayment.create({
      provider: "razorpay",
      providerOrderId: rzpData.id,
      user: req.user.id,
      customer: sanitizedCustomer,
      items: pendingItems,
      couponCode: normalizedCoupon,
      amount: summary.total,
      amountInPaise: rzpData.amount,
      currency: rzpData.currency || "INR",
      clearCart: clearCart === true,
    });

    return res.status(201).json({
      success: true,
      data: {
        razorpayOrderId: rzpData.id,
        amount: rzpData.amount,
        currency: rzpData.currency || "INR",
        keyId: env.razorpayKeyId,
        summary: {
          subtotal: summary.subtotal,
          shipping: summary.shipping,
          discount: summary.discount,
          total: summary.total,
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

// Verify Razorpay HMAC signature and payment capture status, then create the paid Order
router.post("/razorpay/verify", requireAuth, async (req, res, next) => {
  try {
    if (!env.razorpayKeyId || !env.razorpayKeySecret) {
      return next(
        new AppError("Razorpay is not configured on the server. Payment cannot be verified.", 503)
      );
    }

    const {
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
      razorpay_signature: razorpaySignature,
      customer,
      items,
      couponCode = "",
      clearCart = false,
    } = req.body || {};

    if (
      typeof razorpayOrderId !== "string" ||
      !razorpayOrderId.trim() ||
      typeof razorpayPaymentId !== "string" ||
      !razorpayPaymentId.trim() ||
      typeof razorpaySignature !== "string" ||
      !razorpaySignature.trim()
    ) {
      return next(
        new AppError(
          "Valid Razorpay payment ID, order ID, and signature are required. Payment was not completed.",
          400
        )
      );
    }

    const cleanOrderId = razorpayOrderId.trim();
    const cleanPaymentId = razorpayPaymentId.trim();
    const pending = await PendingPayment.findOne({ provider: "razorpay", providerOrderId: cleanOrderId });

    if (pending && pending.user.toString() !== req.user.id) {
      return next(new AppError("You do not have permission to verify this payment.", 403));
    }

    const existingOrder = await Order.findOne({ razorpayOrderId: cleanOrderId }).lean();
    if (existingOrder) {
      if (existingOrder.customer.toString() !== req.user.id) {
        return next(new AppError("You do not have permission to view this order.", 403));
      }
      return res.status(200).json({
        success: true,
        message: "Payment already verified.",
        data: { order: orderResponse(existingOrder), notification: null, notificationWarning: "" },
      });
    }

    const expectedSignature = createHmac("sha256", env.razorpayKeySecret)
      .update(`${cleanOrderId}|${cleanPaymentId}`)
      .digest("hex");

    if (!safeCompareHex(expectedSignature, razorpaySignature.trim())) {
      return next(new AppError("Invalid Razorpay payment signature. Payment was not verified.", 400));
    }

    // Confirm the payment directly with Razorpay API before fulfilling.
    const authHeader = Buffer.from(`${env.razorpayKeyId}:${env.razorpayKeySecret}`).toString("base64");
    const paymentRes = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(cleanPaymentId)}`,
      {
        method: "GET",
        headers: { Authorization: `Basic ${authHeader}` },
      }
    );
    const paymentData = await paymentRes.json();
    if (!paymentRes.ok) {
      return next(new AppError(paymentData?.error?.description || "Could not verify payment status with Razorpay.", 502));
    }
    if (paymentData.order_id !== cleanOrderId) {
      return next(new AppError("Razorpay payment does not match this order.", 400));
    }
    if (!["captured", "authorized"].includes(paymentData.status)) {
      return next(new AppError(`Payment has not been completed (status: ${paymentData.status}).`, 409));
    }
    if (pending && paymentData.amount !== pending.amountInPaise) {
      return next(new AppError("Razorpay payment amount does not match the order total.", 400));
    }

    let result;
    if (pending) {
      result = await fulfillPendingPayment({ pending, paymentId: cleanPaymentId });
    } else {
      result = await createOrderWithInventory({
        userId: req.user.id,
        customer,
        items,
        couponCode,
        paymentMethod: "razorpay",
        paymentStatus: "paid",
        status: "confirmed",
        razorpayOrderId: cleanOrderId,
        paymentId: cleanPaymentId,
        clearCart: clearCart === true,
      });
    }

    return res.status(result.duplicate ? 200 : 201).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
});

// Handle signed Razorpay webhooks (payment.captured / payment.failed)
router.post("/razorpay/webhook", async (req, res, next) => {
  try {
    const signature = req.headers["x-razorpay-signature"];
    if (!env.razorpayWebhookSecret) {
      return next(new AppError("Razorpay webhook secret is not configured.", 503));
    }
    if (typeof signature !== "string" || !req.rawBody) {
      return next(new AppError("Missing webhook signature or body.", 400));
    }

    const expected = createHmac("sha256", env.razorpayWebhookSecret)
      .update(req.rawBody)
      .digest("hex");

    if (!safeCompareHex(expected, signature)) {
      return next(new AppError("Invalid webhook signature.", 400));
    }

    const event = req.body?.event;
    const paymentEntity = req.body?.payload?.payment?.entity;
    const razorpayOrderId = paymentEntity?.order_id;
    const paymentId = paymentEntity?.id;

    if (razorpayOrderId) {
      if (event === "payment.captured") {
        let updatedOrder = await Order.findOneAndUpdate(
          { razorpayOrderId },
          { $set: { paymentStatus: "paid", ...(paymentId ? { paymentId } : {}) } },
          { new: true }
        );

        if (!updatedOrder) {
          const pending = await PendingPayment.findOne({ provider: "razorpay", providerOrderId: razorpayOrderId });
          if (pending && pending.status !== "completed") {
            const fulfilled = await fulfillPendingPayment({ pending, paymentId: paymentId || "" });
            updatedOrder = await Order.findById(fulfilled.order.id);
          }
        }

        if (updatedOrder) {
          await notifyPaymentEvent(updatedOrder, {
            title: "Payment received",
            message: `Payment for order ${updatedOrder.orderNumber} was confirmed.`,
            subject: `BookNest Payment Confirmed — ${updatedOrder.orderNumber}`,
            text: `Hi ${updatedOrder.customerName}, your payment for order ${updatedOrder.orderNumber} (INR ${updatedOrder.total.toFixed(2)}) has been confirmed.`,
          });
        }
      } else if (event === "payment.failed") {
        await PendingPayment.updateOne(
          { provider: "razorpay", providerOrderId: razorpayOrderId, status: "pending" },
          { $set: { status: "failed" } }
        );
        const updatedOrder = await Order.findOneAndUpdate(
          { razorpayOrderId, paymentStatus: { $ne: "paid" } },
          { $set: { paymentStatus: "failed" } },
          { new: true }
        );
        if (updatedOrder) {
          await notifyPaymentEvent(updatedOrder, {
            title: "Payment failed",
            message: `Payment for order ${updatedOrder.orderNumber} failed. Please retry.`,
            subject: `BookNest Payment Failed — ${updatedOrder.orderNumber}`,
            text: `Hi ${updatedOrder.customerName}, the payment for order ${updatedOrder.orderNumber} failed. Please retry from your account.`,
          });
        }
      }
    }

    res.status(200).json({ success: true, received: true });
  } catch (error) {
    next(error);
  }
});

// ==================== STRIPE ====================

// Create a Stripe Checkout Session and store a PendingPayment record
router.post("/stripe/session", requireAuth, async (req, res, next) => {
  try {
    if (!env.stripeSecretKey) {
      return next(
        new AppError(
          "Stripe is not configured yet. Add STRIPE_SECRET_KEY to backend/.env to accept real online payments, or choose Cash on Delivery.",
          503
        )
      );
    }

    const { customer, items, couponCode = "", clearCart = false } = req.body || {};
    const summary = await buildCheckoutSummary({ customer, items, couponCode });
    const amountInPaise = Math.round(summary.total * 100);

    if (amountInPaise <= 0) {
      return next(new AppError("Order total must be greater than zero for online payment.", 400));
    }

    const sanitizedCustomer = {
      name: customer.name.trim(),
      email: customer.email.trim().toLowerCase(),
      phone: customer.phone.trim(),
      address: customer.address.trim(),
    };
    const pendingItems = normalizePendingItems(items);
    const normalizedCoupon = summary.coupon?.code || "";
    const totalCopies = summary.orderItems.reduce((sum, item) => sum + item.quantity, 0);

    const clientBaseUrl = getPrimaryClientUrl(req);
    const description = summary.orderItems
      .map((item) => `${item.title} x${item.quantity}`)
      .join(", ")
      .slice(0, 450);

    const formBody = new URLSearchParams({
      mode: "payment",
      success_url: `${clientBaseUrl}/?stripe_session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientBaseUrl}/?stripe_payment=cancelled`,
      customer_email: sanitizedCustomer.email,
      client_reference_id: req.user.id,
      "line_items[0][price_data][currency]": "inr",
      "line_items[0][price_data][unit_amount]": String(amountInPaise),
      "line_items[0][price_data][product_data][name]": `BookNest Order (${totalCopies} book${totalCopies === 1 ? "" : "s"})`,
      "line_items[0][price_data][product_data][description]": description,
      "line_items[0][quantity]": "1",
      "metadata[userId]": req.user.id,
      "metadata[couponCode]": normalizedCoupon,
    });

    const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.stripeSecretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formBody.toString(),
    });

    const stripeData = await stripeRes.json();
    if (!stripeRes.ok) {
      return next(new AppError(stripeData?.error?.message || "Unable to initialize Stripe checkout.", 502));
    }

    await PendingPayment.create({
      provider: "stripe",
      providerOrderId: stripeData.id,
      user: req.user.id,
      customer: sanitizedCustomer,
      items: pendingItems,
      couponCode: normalizedCoupon,
      amount: summary.total,
      amountInPaise,
      currency: "INR",
      clearCart: clearCart === true,
    });

    return res.status(201).json({
      success: true,
      data: {
        sessionId: stripeData.id,
        url: stripeData.url,
        amount: amountInPaise,
        currency: "INR",
        publishableKey: env.stripePublishableKey,
        summary: {
          subtotal: summary.subtotal,
          shipping: summary.shipping,
          discount: summary.discount,
          total: summary.total,
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

// Verify a completed Stripe Checkout Session on redirect return and fulfill the Order
router.post("/stripe/verify", requireAuth, async (req, res, next) => {
  try {
    if (!env.stripeSecretKey) {
      return next(
        new AppError("Stripe is not configured on the server. Payment cannot be verified.", 503)
      );
    }

    const rawSessionId = req.body?.sessionId || req.body?.session_id;
    if (typeof rawSessionId !== "string" || !rawSessionId.trim()) {
      return next(new AppError("Stripe session ID is required.", 400));
    }

    const sessionId = rawSessionId.trim();
    const pending = await PendingPayment.findOne({ provider: "stripe", providerOrderId: sessionId });

    if (pending && pending.user.toString() !== req.user.id) {
      return next(new AppError("You do not have permission to verify this payment.", 403));
    }

    const existingOrder = await Order.findOne({ stripeSessionId: sessionId }).lean();
    if (existingOrder) {
      if (existingOrder.customer.toString() !== req.user.id) {
        return next(new AppError("You do not have permission to view this order.", 403));
      }
      return res.status(200).json({
        success: true,
        message: "Payment already verified.",
        data: { order: orderResponse(existingOrder), notification: null, notificationWarning: "" },
      });
    }

    if (!pending) {
      return next(new AppError("Stripe checkout session not found or expired.", 404));
    }

    const stripeRes = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${env.stripeSecretKey}`,
        },
      }
    );
    const session = await stripeRes.json();

    if (!stripeRes.ok) {
      return next(new AppError(session?.error?.message || "Unable to verify Stripe payment.", 502));
    }
    if (session.payment_status !== "paid") {
      return next(new AppError("Stripe payment has not been completed yet.", 409));
    }
    if (typeof session.amount_total === "number" && session.amount_total !== pending.amountInPaise) {
      return next(new AppError("Stripe payment amount mismatch.", 400));
    }

    const paymentId =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id || session.id;

    const result = await fulfillPendingPayment({ pending, paymentId });
    return res.status(result.duplicate ? 200 : 201).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
});

// Handle signed Stripe webhooks (checkout.session.completed / checkout.session.expired)
router.post("/stripe/webhook", async (req, res, next) => {
  try {
    const signatureHeader = req.headers["stripe-signature"];
    if (!env.stripeWebhookSecret) {
      return next(new AppError("Stripe webhook secret is not configured.", 503));
    }
    if (!verifyStripeWebhookSignature(req.rawBody, signatureHeader, env.stripeWebhookSecret)) {
      return next(new AppError("Invalid Stripe webhook signature.", 400));
    }

    const event = req.body;
    const obj = event?.data?.object;

    if (event?.type === "checkout.session.completed" && obj?.id) {
      const sessionId = obj.id;
      if (obj.payment_status === "paid") {
        const paymentId =
          typeof obj.payment_intent === "string"
            ? obj.payment_intent
            : obj.payment_intent?.id || sessionId;

        let updatedOrder = await Order.findOneAndUpdate(
          { stripeSessionId: sessionId },
          { $set: { paymentStatus: "paid", ...(paymentId ? { paymentId } : {}) } },
          { new: true }
        );

        if (!updatedOrder) {
          const pending = await PendingPayment.findOne({ provider: "stripe", providerOrderId: sessionId });
          if (pending && pending.status !== "completed") {
            const fulfilled = await fulfillPendingPayment({ pending, paymentId });
            updatedOrder = await Order.findById(fulfilled.order.id);
          }
        }

        if (updatedOrder) {
          await notifyPaymentEvent(updatedOrder, {
            title: "Payment received",
            message: `Stripe payment for order ${updatedOrder.orderNumber} was confirmed.`,
            subject: `BookNest Payment Confirmed — ${updatedOrder.orderNumber}`,
            text: `Hi ${updatedOrder.customerName}, your Stripe payment for order ${updatedOrder.orderNumber} (INR ${updatedOrder.total.toFixed(2)}) has been confirmed.`,
          });
        }
      }
    } else if (event?.type === "checkout.session.expired" && obj?.id) {
      await PendingPayment.updateOne(
        { provider: "stripe", providerOrderId: obj.id, status: "pending" },
        { $set: { status: "failed" } }
      );
      const updatedOrder = await Order.findOneAndUpdate(
        { stripeSessionId: obj.id, paymentStatus: { $ne: "paid" } },
        { $set: { paymentStatus: "failed" } },
        { new: true }
      );
      if (updatedOrder) {
        await notifyPaymentEvent(updatedOrder, {
          title: "Payment session expired",
          message: `Payment session for order ${updatedOrder.orderNumber} expired. Please retry.`,
          subject: `BookNest Payment Expired — ${updatedOrder.orderNumber}`,
          text: `Hi ${updatedOrder.customerName}, your payment session for order ${updatedOrder.orderNumber} expired. Please retry checkout from BookNest.`,
        });
      }
    }

    res.status(200).json({ success: true, received: true });
  } catch (error) {
    next(error);
  }
});

export default router;
