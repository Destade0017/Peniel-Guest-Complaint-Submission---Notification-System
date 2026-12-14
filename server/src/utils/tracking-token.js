import crypto from "node:crypto";
import { env } from "../config/env.js";

/**
 * Generate a cryptographically secure, high-entropy tracking token (256 bits)
 * and its SHA-256 hash for database storage.
 */
export function generateTrackingToken() {
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashTrackingToken(token);
  const expiresAt = new Date(Date.now() + env.TRACKING_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  return { token, tokenHash, expiresAt };
}

export function hashTrackingToken(token) {
  return crypto.createHash("sha256").update(String(token || "")).digest("hex");
}

export function buildTrackingUrl(token) {
  const base = env.CLIENT_ORIGIN.replace(/\/+$/, "");
  return `${base}/track?token=${encodeURIComponent(token)}`;
}
