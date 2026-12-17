import { FEEDBACK_KINDS, FEEDBACK_TOPICS } from "@shared/utils/feedbackConfig.js";
import { COMPLAINT_BLOCKS } from "./validateComplaint.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_CHAR_REGEX = /^\+?[0-9\s\-()]+$/;

function normalizeOptionalString(value) {
  if (typeof value !== "string") return "";
  return value.trim();
}

export function validateFeedbackForm(values = {}) {
  const errors = {};

  if (!FEEDBACK_KINDS.includes(values.kind)) {
    errors.kind = "Select a valid feedback type (General, Suggestion, or Compliment).";
  }

  if (!FEEDBACK_TOPICS.includes(values.topic)) {
    errors.topic = "Select a feedback topic.";
  }

  const message = typeof values.message === "string" ? values.message.trim() : "";
  if (message.length < 5) {
    errors.message = "Feedback message must be at least 5 characters.";
  } else if (message.length > 3000) {
    errors.message = "Feedback message must be 3000 characters or fewer.";
  }

  if (values.rating !== null && values.rating !== undefined && values.rating !== "") {
    const isInt = typeof values.rating === "number" && Number.isInteger(values.rating);
    if (!isInt || values.rating < 1 || values.rating > 5) {
      errors.rating = "Rating must be a whole number between 1 and 5.";
    }
  }

  const guestName = normalizeOptionalString(values.guestName);
  if (guestName) {
    if (guestName.length < 2) {
      errors.guestName = "Name must be at least 2 characters.";
    } else if (guestName.length > 100) {
      errors.guestName = "Name must be 100 characters or fewer.";
    }
  }

  const email = normalizeOptionalString(values.email);
  if (email) {
    if (!EMAIL_REGEX.test(email) || email.length > 254) {
      errors.email = "Enter a valid email address.";
    }
  }

  const phone = normalizeOptionalString(values.phone);
  if (phone) {
    const digits = phone.replace(/\D/g, "");
    if (phone.length < 7 || phone.length > 20 || !PHONE_CHAR_REGEX.test(phone) || digits.length < 7) {
      errors.phone = "Enter a valid phone number (7–20 characters).";
    }
  }

  const roomNumber = normalizeOptionalString(values.roomNumber);
  if (roomNumber && roomNumber.length > 30) {
    errors.roomNumber = "Apartment/room number must be 30 characters or fewer.";
  }

  const block = normalizeOptionalString(values.block);
  if (block && !COMPLAINT_BLOCKS.includes(block)) {
    errors.block = "Select a valid block (Elim, Bethany, or Ebenezer).";
  }

  return errors;
}

export function buildFeedbackPayload(values = {}) {
  const rawRating = values.rating;
  const rating =
    typeof rawRating === "number" && Number.isInteger(rawRating) && rawRating >= 1 && rawRating <= 5
      ? rawRating
      : null;

  const opt = (val) => {
    const trimmed = normalizeOptionalString(val);
    return trimmed ? trimmed : null;
  };

  return {
    kind: values.kind,
    topic: values.topic,
    message: typeof values.message === "string" ? values.message.trim() : "",
    rating,
    guestName: opt(values.guestName),
    email: opt(values.email) ? opt(values.email).toLowerCase() : null,
    phone: opt(values.phone),
    roomNumber: opt(values.roomNumber),
    block: opt(values.block),
  };
}
