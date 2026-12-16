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

export const FEEDBACK_ACTIVITY_LABELS = Object.freeze({
  FEEDBACK_SUBMITTED: "Feedback Submitted",
  NOTE_ADDED: "Internal Note Added",
  STATUS_CHANGED: "Status Updated",
  ARCHIVED: "Feedback Archived",
  REOPENED: "Feedback Reopened",
});

const NORMAL_NEXT_STATUS = Object.freeze({
  NEW: "REVIEWED",
  REVIEWED: "ACTION_REQUIRED",
  ACTION_REQUIRED: "COMPLETED",
});

const FRONT_DESK_ARCHIVABLE_STATUSES = Object.freeze(new Set(["REVIEWED", "COMPLETED"]));
const VALID_STATUS_SET = Object.freeze(new Set(FEEDBACK_STATUSES));

const NO_ACTIONS = Object.freeze({
  nextStatus: null,
  nextStatusLabel: null,
  canArchive: false,
  canReopen: false,
  canManageStatus: false,
});

/**
 * Computes UI-available feedback workflow actions for a given role and current status.
 * UI convenience only — backend authorization remains authoritative.
 */
export function getAllowedFeedbackActions(role, status) {
  if (!VALID_STATUS_SET.has(status)) {
    return { ...NO_ACTIONS };
  }

  if (role === "MANAGEMENT") {
    const nextStatus = NORMAL_NEXT_STATUS[status] || null;
    const canArchive = status !== "ARCHIVED";
    const canReopen = status === "ARCHIVED";
    return {
      nextStatus,
      nextStatusLabel: nextStatus ? FEEDBACK_STATUS_LABELS[nextStatus] : null,
      canArchive,
      canReopen,
      canManageStatus: Boolean(nextStatus || canArchive || canReopen),
    };
  }

  if (role === "FRONT_DESK") {
    const nextStatus = NORMAL_NEXT_STATUS[status] || null;
    const canArchive = FRONT_DESK_ARCHIVABLE_STATUSES.has(status);
    return {
      nextStatus,
      nextStatusLabel: nextStatus ? FEEDBACK_STATUS_LABELS[nextStatus] : null,
      canArchive,
      canReopen: false,
      canManageStatus: Boolean(nextStatus || canArchive),
    };
  }

  return { ...NO_ACTIONS };
}
