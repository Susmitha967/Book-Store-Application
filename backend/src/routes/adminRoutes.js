/**
 * Admin dashboard operations: low-stock inventory alerts, payment ledger, and sales analytics.
 */
import { Router } from "express";
import Book from "../models/Book.js";
import Order from "../models/Order.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth, requireRole("admin"));

// List books at or below a configurable stock threshold
router.get("/inventory/low-stock", async (req, res, next) => {
  try {
    const threshold = Math.max(0, Number.parseInt(req.query.threshold, 10) || 10);
    const books = await Book.find({ stock: { $lte: threshold } })
      .sort({ stock: 1, title: 1 })
      .select("title author isbn category price stock seller")
      .lean();

    res.status(200).json({
      success: true,
      data: books.map(({ _id, seller, ...rest }) => ({
        id: _id.toString(),
        sellerId: seller ? seller.toString() : null,
        ...rest,
      })),
    });
  } catch (error) {
    next(error);
  }
});

// List payment records extracted from orders with optional status/method filters
router.get("/payments", async (req, res, next) => {
  try {
    const filter = {};
    if (typeof req.query.status === "string" && req.query.status.trim()) {
      filter.paymentStatus = req.query.status.trim();
    }
    if (typeof req.query.method === "string" && req.query.method.trim()) {
      filter.paymentMethod = req.query.method.trim();
    }

    const orders = await Order.find(filter)
      .sort({ createdAt: -1 })
      .select("orderNumber customerName customerEmail paymentMethod paymentStatus razorpayOrderId stripeSessionId paymentId total status createdAt")
      .lean();

    res.status(200).json({
      success: true,
      data: orders.map((o) => ({
        orderId: o._id.toString(),
        orderNumber: o.orderNumber,
        customerName: o.customerName,
        customerEmail: o.customerEmail,
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        razorpayOrderId: o.razorpayOrderId || "",
        stripeSessionId: o.stripeSessionId || "",
        paymentId: o.paymentId || "",
        amount: o.total,
        orderStatus: o.status,
        createdAt: o.createdAt,
      })),
    });
  } catch (error) {
    next(error);
  }
});

// Aggregate revenue, order counts by status, top-selling books, and daily sales trends
router.get("/analytics", async (req, res, next) => {
  try {
    const now = new Date();
    const defaultFrom = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const fromDate = req.query.from ? new Date(req.query.from) : defaultFrom;
    const toDate = req.query.to ? new Date(req.query.to) : now;

    const dateMatch = {};
    if (!Number.isNaN(fromDate.getTime())) dateMatch.$gte = fromDate;
    if (!Number.isNaN(toDate.getTime())) dateMatch.$lte = toDate;

    const baseMatch = Object.keys(dateMatch).length > 0 ? { createdAt: dateMatch } : {};

    const [summaryAgg, statusAgg, topBooksAgg, trendAgg] = await Promise.all([
      Order.aggregate([
        { $match: { ...baseMatch, status: { $ne: "cancelled" } } },
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: "$total" },
            totalOrders: { $sum: 1 },
            averageOrderValue: { $avg: "$total" },
            paidOrders: {
              $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0] },
            },
          },
        },
      ]),
      Order.aggregate([
        { $match: baseMatch },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      Order.aggregate([
        { $match: { ...baseMatch, status: { $ne: "cancelled" } } },
        { $unwind: "$items" },
        {
          $group: {
            _id: "$items.bookId",
            title: { $first: "$items.title" },
            author: { $first: "$items.author" },
            unitsSold: { $sum: "$items.quantity" },
            revenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
          },
        },
        { $sort: { unitsSold: -1, revenue: -1 } },
        { $limit: 10 },
      ]),
      Order.aggregate([
        { $match: { ...baseMatch, status: { $ne: "cancelled" } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            revenue: { $sum: "$total" },
            orders: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
    ]);

    const summaryRaw = summaryAgg[0] || {
      totalRevenue: 0,
      totalOrders: 0,
      averageOrderValue: 0,
      paidOrders: 0,
    };

    const ordersByStatus = {};
    for (const row of statusAgg) {
      ordersByStatus[row._id] = row.count;
    }

    res.status(200).json({
      success: true,
      data: {
        summary: {
          totalRevenue: Math.round(summaryRaw.totalRevenue * 100) / 100,
          totalOrders: summaryRaw.totalOrders,
          averageOrderValue: Math.round((summaryRaw.averageOrderValue || 0) * 100) / 100,
          paidOrders: summaryRaw.paidOrders,
        },
        ordersByStatus,
        topSellingBooks: topBooksAgg.map((b) => ({
          bookId: b._id.toString(),
          title: b.title,
          author: b.author,
          unitsSold: b.unitsSold,
          revenue: Math.round(b.revenue * 100) / 100,
        })),
        salesTrend: trendAgg.map((t) => ({
          date: t._id,
          revenue: Math.round(t.revenue * 100) / 100,
          orders: t.orders,
        })),
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;

