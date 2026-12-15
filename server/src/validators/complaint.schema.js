import { z } from "zod";
import { CATEGORY_KEYS, COMPLAINT_BLOCKS } from "../config/complaint-routing.js";

function normalizeWhitespace(value) {
  return value.trim().replace(/\s+/g, " ");
}

const phoneSchema = z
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
  });

export const createComplaintSchema = z.object({
  guestName: z
    .string({ error: "Enter your full name." })
    .transform(normalizeWhitespace)
    .pipe(
      z
        .string()
        .min(2, "Full name must be at least 2 characters.")
        .max(100, "Full name must be 100 characters or fewer.")
    ),
  roomNumber: z
    .string({ error: "Enter your apartment or room number." })
    .transform(normalizeWhitespace)
    .pipe(
      z
        .string()
        .min(1, "Enter your apartment or room number.")
        .max(30, "Apartment/room number must be 30 characters or fewer.")
    ),
  block: z.enum(COMPLAINT_BLOCKS, {
    error: "Select a valid block (Elim, Bethany, or Ebenezer).",
  }),
  phone: phoneSchema,
  email: z
    .string({ error: "Enter a valid email address." })
    .trim()
    .toLowerCase()
    .max(254, "Email address is too long.")
    .email("Enter a valid email address."),
  category: z.enum(CATEGORY_KEYS, {
    error: "Select a valid complaint category.",
  }),
  subject: z
    .string({ error: "Enter a complaint subject." })
    .transform(normalizeWhitespace)
    .pipe(
      z
        .string()
        .min(3, "Subject must be at least 3 characters.")
        .max(150, "Subject must be 150 characters or fewer.")
    ),
  description: z
    .string({ error: "Describe your complaint." })
    .trim()
    .min(10, "Complaint description must be at least 10 characters.")
    .max(3000, "Complaint description must be 3000 characters or fewer."),
});

/**
 * Validate raw complaint payload and return field-level error map matching DATA_AND_API.md.
 */
export function validateComplaintInput(payload) {
  const result = createComplaintSchema.safeParse(payload ?? {});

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
