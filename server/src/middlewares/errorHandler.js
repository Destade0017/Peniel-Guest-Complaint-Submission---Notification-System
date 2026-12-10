import { AppError } from "../utils/app-error.js";
import { logger } from "../utils/logger.js";

export function notFoundHandler(req, res) {
  res.status(404).json({
    message: "Route not found.",
  });
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err?.type === "entity.too.large") {
    return res.status(413).json({
      message: "Request body is too large.",
    });
  }

  if (err instanceof SyntaxError && err.status === 400) {
    return res.status(400).json({
      message: "Invalid JSON payload.",
    });
  }

  if (err instanceof AppError && err.isOperational) {
    const body = { message: err.message };
    if (err.errors) {
      body.errors = err.errors;
    }
    return res.status(err.statusCode).json(body);
  }

  logger.error("unhandled_error", {
    requestId: req.id,
    errorCode: err?.code || err?.name || "UNKNOWN_ERROR",
  });

  return res.status(500).json({
    message: "Something went wrong. Please try again.",
  });
}
