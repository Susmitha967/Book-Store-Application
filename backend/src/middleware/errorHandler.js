/**
 * Express 404 fallback and centralized JSON error-handling middleware.
 */
import env from "../config/env.js";
import AppError from "../utils/AppError.js";

/** Forward unmatched routes as a 404 AppError. */
export function notFound(req, _res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

/** Serialize operational and unexpected errors into a consistent JSON payload. */
export function errorHandler(err, _req, res, _next) {
  const statusCode = err.statusCode || 500;
  const response = {
    success: false,
    message: err.message || "Internal server error",
  };

  if (env.nodeEnv === "development" && err.stack) {
    response.stack = err.stack;
  }

  res.status(statusCode).json(response);
}

