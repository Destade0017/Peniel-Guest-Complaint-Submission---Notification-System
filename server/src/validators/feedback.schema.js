import { z } from "zod";
import { COMPLAINT_BLOCKS } from "../config/complaint-routing.js";
import { FEEDBACK_KINDS, FEEDBACK_TOPICS } from "../config/feedback-topics.js";

function normalizeWhitespace(value) {
  return value.trim().replace(/\s+/g, " ");
}

function emptyToNull(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === "string" && value.trim() === "") return null;
  return value;
}

const optionalGuestNameSchema = z.preprocess(
  emptyToNull,
  z
    .string({ error: "Enter a valid name." })
    .transform(normalizeWhitespace)
    .pipe(
      z
        .string()
        .min(2, "Name must be at least 2 characters.")
        .max(100, "Name must be 100 characters or fewer.")
    )
    .nullable()
);

const optionalEmailSchema = z.preprocess(
  emptyToNull,
  z
    .string({ error: "Enter a valid email address." })
    .trim()
    .toLowerCase()
    .max(254, "Email address is too long.")
    .email("Enter a valid email address.")
    .nullable()
);

const optionalPhoneSchema = z.preprocess(
  emptyToNull,
  z
    .string({ error: "Enter a valid phone number." })
    .transform(normalizeWhitespace)
    .refine((val) => val.length >= 7 && val.length <= 20, {
      message: "Enter a valid phone number (7–20 characters).",
    })
    .refine((val) => /^\+?[0-9\s\-()]+$/.test(val), {
      message: "Phone number contains invalid characters.",
    })
    .refine((val) => val.replace(/\D/g, "").length >= 7, {
      message: "Enter a valid phone number with at least 7 digits.",
    })
    .nullable()
);

const optionalRoomSchema = z.preprocess(
  emptyToNull,
  z
    .string({ error: "Enter a valid apartment or room number." })
    .transform(normalizeWhitespace)
    .pipe(
      z
        .string()
        .min(1, "Enter a valid apartment or room number.")
        .max(30, "Apartment/room number must be 30 characters or fewer.")
    )
    .nullable()
);

const optionalBlockSchema = z.preprocess(
  emptyToNull,
  z
    .enum(COMPLAINT_BLOCKS, {
      error: "Select a valid block (Elim, Bethany, or Ebenezer).",
    })
    .nullable()
);

const optionalRatingSchema = z.preprocess(
  (value) => (value === undefined || value === null ? null : value),
  z
    .number({ error: "Rating must be a whole number between 1 and 5." })
    .int("Rating must be a whole number between 1 and 5.")
    .min(1, "Rating must be between 1 and 5.")
    .max(5, "Rating must be between 1 and 5.")
    .nullable()
);

export const createFeedbackSchema = z.object({
  kind: z.enum(FEEDBACK_KINDS, {
    error: "Select a valid feedback kind (GENERAL, SUGGESTION, or COMPLIMENT).",
  }),
  topic: z.enum(FEEDBACK_TOPICS, {
    error: "Select a valid feedback topic.",
  }),
  message: z
    .string({ error: "Enter your feedback message." })
    .trim()
    .min(5, "Feedback message must be at least 5 characters.")
    .max(3000, "Feedback message must be 3000 characters or fewer."),
  rating: optionalRatingSchema,
  guestName: optionalGuestNameSchema,
  email: optionalEmailSchema,
  phone: optionalPhoneSchema,
  roomNumber: optionalRoomSchema,
  block: optionalBlockSchema,
});

/**
 * Validate raw guest feedback payload and return a field-level error map.
 * Strips unknown/client-supplied privileged fields (status, reference, departmentKey, etc.).
 */
export function validateFeedbackInput(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return {
      success: false,
      data: null,
      errors: { form: "Invalid feedback payload." },
    };
  }

  const result = createFeedbackSchema.safeParse(payload);

  if (result.success) {
    return { success: true, data: result.data, errors: null };
  }

  const errors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0] ? String(issue.path[0]) : "form";
    if (!errors[field]) {
      errors[field] = issue.message;
    }
  }

  return { success: false, data: null, errors };
}
