import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";

export function createComplaintRateLimiter(options = {}) {
  return rateLimit({
    windowMs: options.windowMs ?? env.RATE_LIMIT_WINDOW_MS,
    limit: options.limit ?? env.RATE_LIMIT_MAX_REQUESTS,
    standardHeaders: true,
    legacyHeaders: false,
    skip: options.skip ?? (() => env.NODE_ENV === "test"),
    message: {
      message: "Too many submissions. Please wait a moment and try again.",
    },
  });
}

export const complaintRateLimitter = createComplaintRateLimiter();
