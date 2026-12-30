/**
 * Health check endpoint reporting Express uptime and MongoDB connection state.
 */
import { Router } from "express";
import { getDatabaseStatus } from "../config/db.js";

const router = Router();

// GET /api/health — used to verify backend availability and DB connectivity
router.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    status: "ok",
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    database: getDatabaseStatus(),
  });
});

export default router;

