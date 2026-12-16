/**
 * Authoritative v2.2 Feedback configuration (Q-5, Q-5b).
 * Feedback topics are validated server-side and never auto-assign departments.
 */
export const FEEDBACK_TOPICS = Object.freeze([
  "Facilities",
  "Accommodation",
  "Food",
  "Staff",
  "Services",
  "Security",
  "Overall Experience",
  "Other",
]);

export const FEEDBACK_KINDS = Object.freeze(["GENERAL", "SUGGESTION", "COMPLIMENT"]);
