import { ApiError } from "../utils/ApiError.js";
import { env } from "../config/env.js";

export const notFoundHandler = (req, _res, next) => {
  next(new ApiError(404, `Route not found: ${req.originalUrl}`));
};

export const errorHandler = (err, _req, res, _next) => {
  let statusCode = err?.statusCode || 500;
  let message = err?.message || "Internal Server Error";

  if (err?.name === "CastError") {
    statusCode = 400;
    message = "Invalid ID format";
  } else if (err?.name === "ValidationError") {
    statusCode = 400;
    const messages = Object.values(err.errors || {})
      .map((item) => item.message)
      .filter(Boolean);
    message = messages.length > 0 ? messages.join(", ") : "Validation failed";
  } else if (err?.code === 11000) {
    statusCode = 409;
    message = "Duplicate value already exists";
  }

  if (statusCode >= 500) {
    console.error("[Error]", err);
    if (env.nodeEnv === "production") {
      message = "Internal Server Error";
    }
  }

  res.status(statusCode).json({
    success: false,
    message,
    errors: err?.errors || [],
    ...(env.nodeEnv === "development" ? { stack: err?.stack } : {}),
  });
};
