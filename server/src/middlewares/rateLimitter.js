import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { env } from "../config/env.js";

export function createComplaintRateLimiter(options = {}) {
  return rateLimit({
    windowMs: options.windowMs ?? env.RATE_LIMIT_WINDOW_MS,
    limit: options.limit ?? env.RATE_LIMIT_MAX_REQUESTS,
    standardHeaders: true,
    legacyHeaders: false,
    skip: options.skip ?? (() => env.NODE_ENV === "test"),
    ...(options.keyGenerator ? { keyGenerator: options.keyGenerator } : {}),
    message: options.message ?? {
      message: "Too many submissions. Please wait a moment and try again.",
    },
  });
}

export function createGuestCommunicationRateLimiter(options = {}) {
  return createComplaintRateLimiter({
    windowMs: options.windowMs ?? 15 * 60 * 1000,
    limit: options.limit ?? 30,
    skip: options.skip,
    keyGenerator:
      options.keyGenerator ??
      ((req) => (req.user?.id ? `staff:${req.user.id}` : ipKeyGenerator(req.ip))),
    message: options.message ?? {
      message: "Too many guest communication requests. Please wait a moment and try again.",
    },
  });
}

export function createComplaintMessageRateLimiter(options = {}) {
  return createComplaintRateLimiter({
    windowMs: options.windowMs ?? 15 * 60 * 1000,
    limit: options.limit ?? 60,
    skip: options.skip,
    keyGenerator:
      options.keyGenerator ??
      ((req) => (req.user?.id ? `staff:${req.user.id}` : ipKeyGenerator(req.ip))),
    message: options.message ?? {
      message: "Too many messages sent. Please wait a moment and try again.",
    },
  });
}

export function createComplaintMessagePollRateLimiter(options = {}) {
  return createComplaintRateLimiter({
    windowMs: options.windowMs ?? 15 * 60 * 1000,
    limit: options.limit ?? 450,
    skip: options.skip,
    keyGenerator:
      options.keyGenerator ??
      ((req) => (req.user?.id ? `staff:${req.user.id}` : ipKeyGenerator(req.ip))),
    message: options.message ?? {
      message: "Too many message refresh requests. Please wait a moment and try again.",
    },
  });
}

export const complaintRateLimitter = createComplaintRateLimiter();
export const guestCommunicationRateLimiter = createGuestCommunicationRateLimiter();
export const complaintMessageRateLimiter = createComplaintMessageRateLimiter();
export const complaintMessagePollRateLimiter = createComplaintMessagePollRateLimiter();
