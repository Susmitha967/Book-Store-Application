import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import env from "../config/env.js";
import AppError from "../utils/AppError.js";
import Notification from "../models/Notification.js";
import Order from "../models/Order.js";
import { requireAuth } from "../middleware/auth.js";
import { buildCheckoutSummary, createOrderWithInventory } from "../utils/checkoutHelper.js";
import { sendOrderNotificationEmail } from "../utils/mailer.js";

const router = Router();

function safeCompareHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

router.post("/razorpay/order", requireAuth, async (req, res, next) => {
  try {
    const { customer, items, couponCode = "" } = req.body || {};
    const summary = await buildCheckoutSummary({ customer, items, couponCode });
    const amountInPaise = Math.round(summary.total * 100);

    if (amountInPaise <= 0) {
      return next(new AppError("Order total must be greater than zero for online payment.", 400));
    }

    if (env.razorpayKeyId && env.razorpayKeySecret) {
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

      return res.status(201).json({
        success: true,
        data: {
          razorpayOrderId: rzpData.id,
          amount: rzpData.amount,
          currency: rzpData.currency,
          keyId: env.razorpayKeyId,
          summary: {
            subtotal: summary.subtotal,
            shipping: summary.shipping,
            discount: summary.discount,
            total: summary.total,
          },
        },
      });
    }

    if (env.nodeEnv === "production") {
      return next(new AppError("Razorpay is not configured on the server.", 503));
    }

    const mockOrderId = `order_dev_${randomBytes(8).toString("hex")}`;
    return res.status(201).json({
      success: true,
      data: {
        razorpayOrderId: mockOrderId,
        amount: amountInPaise,
        currency: "INR",
        keyId: "rzp_test_placeholder",
        mock: true,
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

router.post("/razorpay/verify", requireAuth, async (req, res, next) => {
  try {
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
      return next(new AppError("Razorpay payment verification details are required.", 400));
    }

    if (!env.razorpayKeySecret) {
      return next(new AppError("Razorpay secret is not configured on the server.", 503));
    }

    const expectedSignature = createHmac("sha256", env.razorpayKeySecret)
      .update(`${razorpayOrderId.trim()}|${razorpayPaymentId.trim()}`)
      .digest("hex");

    if (!safeCompareHex(expectedSignature, razorpaySignature.trim())) {
      return next(new AppError("Invalid Razorpay payment signature.", 400));
    }

    const existingOrder = await Order.findOne({ razorpayOrderId: razorpayOrderId.trim() }).lean();
    if (existingOrder) {
      return res.status(200).json({
        success: true,
        message: "Payment already verified.",
        data: { orderId: existingOrder._id.toString(), orderNumber: existingOrder.orderNumber },
      });
    }

    const result = await createOrderWithInventory({
      userId: req.user.id,
      customer,
      items,
      couponCode,
      paymentMethod: "razorpay",
      paymentStatus: "paid",
      status: "confirmed",
      razorpayOrderId: razorpayOrderId.trim(),
      paymentId: razorpayPaymentId.trim(),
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
        const updatedOrder = await Order.findOneAndUpdate(
          { razorpayOrderId },
          { $set: { paymentStatus: "paid", ...(paymentId ? { paymentId } : {}) } },
          { new: true }
        );
        if (updatedOrder) {
          Notification.create({
            user: updatedOrder.customer,
            type: "payment",
            title: "Payment received",
            message: `Payment for order ${updatedOrder.orderNumber} was confirmed.`,
            relatedId: updatedOrder._id,
          }).catch(() => {});
          sendOrderNotificationEmail({
            to: updatedOrder.customerEmail,
            subject: `BookNest Payment Confirmed — ${updatedOrder.orderNumber}`,
            text: `Hi ${updatedOrder.customerName}, your payment for order ${updatedOrder.orderNumber} (INR ${updatedOrder.total.toFixed(2)}) has been confirmed.`,
          }).catch(() => {});
        }
      } else if (event === "payment.failed") {
        const updatedOrder = await Order.findOneAndUpdate(
          { razorpayOrderId, paymentStatus: { $ne: "paid" } },
          { $set: { paymentStatus: "failed" } },
          { new: true }
        );
        if (updatedOrder) {
          Notification.create({
            user: updatedOrder.customer,
            type: "payment",
            title: "Payment failed",
            message: `Payment for order ${updatedOrder.orderNumber} failed. Please retry.`,
            relatedId: updatedOrder._id,
          }).catch(() => {});
          sendOrderNotificationEmail({
            to: updatedOrder.customerEmail,
            subject: `BookNest Payment Failed — ${updatedOrder.orderNumber}`,
            text: `Hi ${updatedOrder.customerName}, the payment for order ${updatedOrder.orderNumber} failed. Please retry from your account.`,
          }).catch(() => {});
        }
      }
    }

    res.status(200).json({ success: true, received: true });
  } catch (error) {
    next(error);
  }
});

export default router;

