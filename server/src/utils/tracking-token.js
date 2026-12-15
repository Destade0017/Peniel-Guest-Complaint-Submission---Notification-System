import crypto from "node:crypto";
import { env } from "../config/env.js";

export const TERMINAL_TRACKING_TOKEN_TTL_DAYS = 30;
export const TERMINAL_COMPLAINT_STATUSES = Object.freeze(new Set(["CLOSED", "REJECTED"]));

export function isTerminalComplaintStatus(status) {
  return TERMINAL_COMPLAINT_STATUSES.has(status);
}

/**
 * Compute the 30-day tracking-token expiration timestamp for terminal complaints (CLOSED / REJECTED).
 */
export function computeTerminalTokenExpiry(fromDate = new Date()) {
  const base = fromDate instanceof Date ? fromDate : new Date(fromDate);
  return new Date(base.getTime() + TERMINAL_TRACKING_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Generate a cryptographically secure, high-entropy tracking token (256 bits)
 * and its SHA-256 hash for database storage.
 * Active complaints have no time-based expiry (expiresAt = null).
 * Terminal complaints receive a 30-day expiry from `now`.
 */
export function generateTrackingToken({ terminal = false, now = new Date() } = {}) {
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashTrackingToken(token);
  const expiresAt = terminal ? computeTerminalTokenExpiry(now) : null;
  return { token, tokenHash, expiresAt };
}

export function hashTrackingToken(token) {
  return crypto.createHash("sha256").update(String(token || "")).digest("hex");
}

export function buildTrackingUrl(token) {
  const base = env.CLIENT_ORIGIN.replace(/\/+$/, "");
  return `${base}/track?token=${encodeURIComponent(token)}`;
}
