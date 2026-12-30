/**
 * Operational HTTP error carrying a statusCode for the centralized error handler.
 */
export default class AppError extends Error {
  /** Create an operational error with an HTTP status code (defaults to 500). */
  constructor(message, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

