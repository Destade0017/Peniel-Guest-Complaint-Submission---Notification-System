import crypto from "node:crypto";

export function generateFeedbackReference() {
  const datePart = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const randomPart = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `FB-${datePart}-${randomPart}`;
}
