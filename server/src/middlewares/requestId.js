import crypto from "node:crypto";
import { logger } from "../utils/logger.js";

/**
 * Redact the raw token path segment on `/api/v1/tracking/token/:token`
 * before writing HTTP request logs, preserving query strings and unrelated paths.
 */
export function redactTrackingPath(originalUrl) {
  if (typeof originalUrl !== "string") return originalUrl;
  return originalUrl.replace(/(\/api\/v1\/tracking\/token\/)([^/?#]+)/i, "$1[REDACTED]");
}

export function requestIdMiddleware(req, res, next) {
  const incoming = req.headers["x-request-id"];
  const requestId =
    typeof incoming === "string" && incoming.trim().length > 0 && incoming.length <= 100
      ? incoming.trim()
      : crypto.randomUUID();

  req.id = requestId;
  res.setHeader("X-Request-Id", requestId);

  const startedAt = Date.now();
  res.on("finish", () => {
    logger.info("http_request", {
      requestId,
      method: req.method,
      path: redactTrackingPath(req.originalUrl),
      statusCode: res.statusCode,
      durationMs: Date.now() - startedAt,
    });
  });

  next();
}
