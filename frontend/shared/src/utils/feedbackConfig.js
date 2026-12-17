export const FEEDBACK_KINDS = Object.freeze(["GENERAL", "SUGGESTION", "COMPLIMENT"]);

export const FEEDBACK_KIND_LABELS = Object.freeze({
  GENERAL: "General",
  SUGGESTION: "Suggestion",
  COMPLIMENT: "Compliment",
});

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

export const FEEDBACK_STATUSES = Object.freeze([
  "NEW",
  "REVIEWED",
  "ACTION_REQUIRED",
  "COMPLETED",
  "ARCHIVED",
]);

export const FEEDBACK_STATUS_LABELS = Object.freeze({
  NEW: "New",
  REVIEWED: "Reviewed",
  ACTION_REQUIRED: "Action Required",
  COMPLETED: "Completed",
  ARCHIVED: "Archived",
});
