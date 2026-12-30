import { useEffect, useRef, useState } from "react";
import {
  addStaffFeedbackNote,
  archiveStaffFeedback,
  fetchStaffFeedbackDetail,
  reopenStaffFeedback,
  updateStaffFeedbackStatus,
} from "../../api/staffFeedback.js";
import {
  FEEDBACK_ACTIVITY_LABELS,
  FEEDBACK_KIND_LABELS,
  FEEDBACK_STATUS_LABELS,
  getAllowedFeedbackActions,
} from "../../utils/feedbackConfig.js";
import { FeedbackStatusBadge } from "../FeedbackStatusBadge.jsx";
import { useToast } from "../toast/index.js";
import {
  Alert,
  Badge,
  Button,
  Skeleton,
  Textarea,
} from "@shared/components/ui/index.js";

const BLOCK_LABELS = Object.freeze({
  ELIM: "Elim",
  BETHANY: "Bethany",
  EBENEZER: "Ebenezer",
});

const KIND_BADGE_TONES = Object.freeze({
  COMPLIMENT: "sage",
  SUGGESTION: "info",
  GENERAL: "amber",
});

function LockIcon({ className = "h-3.5 w-3.5 shrink-0" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      className={className}
    >
      <rect x="4.5" y="9" width="11" height="7.5" rx="1.75" />
      <path strokeLinecap="round" d="M7 9V6.75a3 3 0 0 1 6 0V9" />
    </svg>
  );
}

function formatLagosDate(isoValue) {
  if (!isoValue) return "";
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-NG", {
      timeZone: "Africa/Lagos",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function formatBlock(block) {
  if (!block) return "";
  return BLOCK_LABELS[block] || block;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatFeedbackActivityActor(actorLabel, actorRole) {
  const label = typeof actorLabel === "string" ? actorLabel.trim() : "";
  const role = typeof actorRole === "string" ? actorRole.trim() : "";

  if (!label && !role) return "";
  if (!role) return `By ${label}`;
  if (!label) return `By Staff (${role})`;

  const lowerLabel = label.toLowerCase();
  const lowerRole = role.toLowerCase();
  const roleSuffixPattern = new RegExp(`\\(\\s*${escapeRegExp(role)}\\s*\\)$`, "i");

  if (lowerLabel === lowerRole || roleSuffixPattern.test(label)) {
    return `By ${label}`;
  }

  return `By ${label} (${role})`;
}

function validateOptionalTransitionNote(rawNote) {
  const trimmed = rawNote.trim();
  if (!trimmed) return { valid: true, note: undefined, error: "" };
  if (trimmed.length < 3) {
    return {
      valid: false,
      note: undefined,
      error: "Transition note must be at least 3 characters when provided.",
    };
  }
  if (trimmed.length > 1500) {
    return {
      valid: false,
      note: undefined,
      error: "Transition note must be 1500 characters or fewer.",
    };
  }
  return { valid: true, note: trimmed, error: "" };
}

function renderRatingStars(rating) {
  const numeric = Number(rating);
  if (!Number.isInteger(numeric) || numeric < 1 || numeric > 5) return null;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--staff-gold-border)] bg-[var(--staff-gold-tint)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--staff-gold-ink)] tabular-nums"
    >
      <span aria-hidden="true" className="text-[11px] leading-none tracking-[0.04em]">
        {"★".repeat(numeric)}{"☆".repeat(5 - numeric)}
      </span>
      <span>Rating: {numeric}/5</span>
    </span>
  );
}

export function FeedbackDetailWorkspace({
  token,
  user,
  feedbackId,
  embedded = false,
  headerActions = null,
  onFeedbackUpdated = null,
  onLogout,
}) {
  const toast = useToast();
  const [feedback, setFeedback] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [transitionNote, setTransitionNote] = useState("");
  const [transitionNoteError, setTransitionNoteError] = useState("");
  const [pendingConfirm, setPendingConfirm] = useState(null); // "ARCHIVE" | "REOPEN" | null
  const [mutating, setMutating] = useState(false);

  const [internalNote, setInternalNote] = useState("");
  const [internalNoteError, setInternalNoteError] = useState("");
  const [noteSubmitting, setNoteSubmitting] = useState(false);

  const mountedRef = useRef(true);
  const activeFeedbackIdRef = useRef(feedbackId);
  activeFeedbackIdRef.current = feedbackId;
  const sessionGenRef = useRef(0);
  const detailReqIdRef = useRef(0);
  const statusMutatingRef = useRef(false);
  const noteSubmittingRef = useRef(false);
  const prevFeedbackIdRef = useRef(feedbackId);

  const canViewContactInfo = user?.role === "MANAGEMENT" || user?.role === "FRONT_DESK";

  function isCurrentSession(targetId, mySessionGen) {
    return (
      mountedRef.current &&
      activeFeedbackIdRef.current === targetId &&
      sessionGenRef.current === mySessionGen
    );
  }

  // Track mount lifecycle safely under React StrictMode
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      sessionGenRef.current += 1;
      detailReqIdRef.current += 1;
      statusMutatingRef.current = false;
      noteSubmittingRef.current = false;
    };
  }, []);

  // Load feedback detail & reset transient record state when feedbackId changes
  useEffect(() => {
    const switchedRecord = prevFeedbackIdRef.current !== feedbackId;
    prevFeedbackIdRef.current = feedbackId;

    sessionGenRef.current += 1;
    const mySessionGen = sessionGenRef.current;
    const reqId = detailReqIdRef.current + 1;
    detailReqIdRef.current = reqId;
    const targetId = feedbackId;

    statusMutatingRef.current = false;
    noteSubmittingRef.current = false;

    const isCurrentLoad = () =>
      isCurrentSession(targetId, mySessionGen) && detailReqIdRef.current === reqId;

    if (switchedRecord) {
      setFeedback(null);
      setTransitionNote("");
      setTransitionNoteError("");
      setInternalNote("");
      setInternalNoteError("");
    }

    setMutating(false);
    setNoteSubmitting(false);
    setPendingConfirm(null);
    setNotFound(false);
    setLoadError("");

    if (!targetId) {
      setFeedback(null);
      setLoading(false);
      setNotFound(true);
      return undefined;
    }

    setLoading(true);

    fetchStaffFeedbackDetail(token, targetId)
      .then((data) => {
        if (!isCurrentLoad()) return;
        if (!data || (data.id && data.id !== targetId)) {
          setFeedback(null);
          setLoadError("Received mismatched feedback details. Please try again.");
          return;
        }
        setFeedback(data);
      })
      .catch((err) => {
        if (!isCurrentLoad()) return;
        if (err?.status === 401) {
          onLogout?.();
          return;
        }
        if (err?.status === 404) {
          setNotFound(true);
          setFeedback(null);
          return;
        }
        setFeedback(null);
        setLoadError(err?.message || "Failed to load feedback details.");
      })
      .finally(() => {
        if (isCurrentLoad()) {
          setLoading(false);
        }
      });

    return () => {
      // Invalidate any in-flight request or mutation tied to this session generation
      sessionGenRef.current += 1;
      detailReqIdRef.current += 1;
    };
  }, [token, feedbackId, reloadKey, onLogout]);

  async function refreshFeedbackSilently(targetId, mySessionGen) {
    const reqId = detailReqIdRef.current + 1;
    detailReqIdRef.current = reqId;
    const isCurrentRefresh = () =>
      isCurrentSession(targetId, mySessionGen) && detailReqIdRef.current === reqId;

    try {
      const latest = await fetchStaffFeedbackDetail(token, targetId);
      if (!isCurrentRefresh()) return;
      if (!latest || (latest.id && latest.id !== targetId)) return;
      setFeedback(latest);
      setNotFound(false);
      onFeedbackUpdated?.(latest);
    } catch (err) {
      if (!isCurrentRefresh()) return;
      if (err?.status === 401) {
        onLogout?.();
      } else if (err?.status === 404) {
        setNotFound(true);
        setFeedback(null);
      }
    }
  }

  async function handleStatusMutation(kind, targetStatus = null) {
    if (statusMutatingRef.current || !feedback || feedback.id !== feedbackId) return;

    const noteCheck = validateOptionalTransitionNote(transitionNote);
    if (!noteCheck.valid) {
      setTransitionNoteError(noteCheck.error);
      return;
    }

    const targetId = feedback.id;
    const mySessionGen = sessionGenRef.current;

    statusMutatingRef.current = true;
    setMutating(true);
    setTransitionNoteError("");

    try {
      let updated;
      if (kind === "ADVANCE") {
        updated = await updateStaffFeedbackStatus(token, targetId, {
          status: targetStatus,
          ...(noteCheck.note !== undefined ? { note: noteCheck.note } : {}),
        });
        if (!isCurrentSession(targetId, mySessionGen)) return;
        toast.success(
          `Status updated to ${FEEDBACK_STATUS_LABELS[updated.status] || updated.status}.`
        );
      } else if (kind === "ARCHIVE") {
        updated = await archiveStaffFeedback(token, targetId, {
          ...(noteCheck.note !== undefined ? { note: noteCheck.note } : {}),
        });
        if (!isCurrentSession(targetId, mySessionGen)) return;
        toast.success("Feedback has been archived.");
      } else if (kind === "REOPEN") {
        updated = await reopenStaffFeedback(token, targetId, {
          ...(noteCheck.note !== undefined ? { note: noteCheck.note } : {}),
        });
        if (!isCurrentSession(targetId, mySessionGen)) return;
        toast.success("Feedback has been reopened to New.");
      }

      if (!isCurrentSession(targetId, mySessionGen)) return;
      if (updated && (!updated.id || updated.id === targetId)) {
        setFeedback(updated);
        onFeedbackUpdated?.(updated);
      }
      setTransitionNote("");
      setPendingConfirm(null);
    } catch (err) {
      if (!isCurrentSession(targetId, mySessionGen)) return;
      if (err?.status === 401) {
        onLogout?.();
        return;
      }
      if (err?.status === 404) {
        setNotFound(true);
        setFeedback(null);
        return;
      }
      if (err?.status === 409) {
        setPendingConfirm(null);
        toast.warning(
          "This feedback was updated by another staff member. The page has been synchronised with the latest version."
        );
        await refreshFeedbackSilently(targetId, mySessionGen);
        return;
      }
      if (err?.status === 403) {
        setPendingConfirm(null);
        toast.error(err?.message || "You do not have permission to perform this action.");
        return;
      }
      if (err?.status === 400) {
        if (err?.errors?.note) {
          setTransitionNoteError(err.errors.note);
        } else {
          toast.error(
            err?.errors?.status || err?.message || "Please check your input and try again."
          );
        }
        return;
      }
      toast.error(err?.message || "Could not update feedback status. Please try again.");
    } finally {
      if (isCurrentSession(targetId, mySessionGen)) {
        statusMutatingRef.current = false;
        setMutating(false);
      }
    }
  }

  async function handleNoteSubmit(event) {
    event.preventDefault();
    if (noteSubmittingRef.current || !feedback || feedback.id !== feedbackId) return;

    const trimmed = internalNote.trim();
    if (trimmed.length < 3) {
      setInternalNoteError("Internal note must be at least 3 characters.");
      return;
    }
    if (trimmed.length > 1500) {
      setInternalNoteError("Internal note must be 1500 characters or fewer.");
      return;
    }

    const targetId = feedback.id;
    const mySessionGen = sessionGenRef.current;

    noteSubmittingRef.current = true;
    setNoteSubmitting(true);
    setInternalNoteError("");

    try {
      await addStaffFeedbackNote(token, targetId, trimmed);
      if (!isCurrentSession(targetId, mySessionGen)) return;
      setInternalNote("");
      toast.success("Internal note added.");
      await refreshFeedbackSilently(targetId, mySessionGen);
    } catch (err) {
      if (!isCurrentSession(targetId, mySessionGen)) return;
      if (err?.status === 401) {
        onLogout?.();
        return;
      }
      if (err?.status === 404) {
        setNotFound(true);
        setFeedback(null);
        return;
      }
      if (err?.status === 403) {
        toast.error(err?.message || "You do not have permission to add notes.");
        return;
      }
      if (err?.status === 400) {
        const fieldMsg = err?.errors?.note;
        if (fieldMsg) {
          setInternalNoteError(fieldMsg);
        } else {
          toast.error(err?.message || "Please check your note and try again.");
        }
        return;
      }
      toast.error(err?.message || "Could not add internal note. Please try again.");
    } finally {
      if (isCurrentSession(targetId, mySessionGen)) {
        noteSubmittingRef.current = false;
        setNoteSubmitting(false);
      }
    }
  }

  const isMismatchedFeedback = Boolean(feedback && feedback.id !== feedbackId);
  const surfaceClasses = embedded
    ? "bg-[var(--bg-elevated)]"
    : "overflow-x-clip rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]";

  if (loading || isMismatchedFeedback) {
    return (
      <div className={surfaceClasses} aria-busy="true">
        <div className="border-b border-[var(--border-hairline)] px-5 py-5 sm:px-6 space-y-3">
          <p className="text-sm text-[var(--text-tertiary)]">Loading feedback details...</p>
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-64" />
        </div>
        <div
          className={
            embedded
              ? "p-5 space-y-4"
              : "grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] xl:divide-x xl:divide-[var(--border-hairline)]"
          }
        >
          <div className={embedded ? "space-y-3" : "p-5 sm:p-6 space-y-3"}>
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-24 w-full" />
          </div>
          {!embedded && (
            <div className="p-5 sm:p-6 space-y-3 bg-[var(--bg-subtle)]/35">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-24 w-full" />
            </div>
          )}
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className={`${surfaceClasses} p-5 sm:p-6`}>
        <Alert tone="warning">
          Feedback record not found. It may have been removed or the link may be invalid.
        </Alert>
      </div>
    );
  }

  if (loadError || !feedback) {
    return (
      <div className={`${surfaceClasses} p-5 sm:p-6`}>
        <Alert
          tone="error"
          action={
            <Button variant="secondary" size="sm" onClick={() => setReloadKey((k) => k + 1)}>
              Retry
            </Button>
          }
        >
          {loadError || "Unable to load feedback details."}
        </Alert>
      </div>
    );
  }

  const actions = getAllowedFeedbackActions(user?.role, feedback.status);
  const activities = Array.isArray(feedback.activities) ? feedback.activities : [];
  const hasGuestInfo = Boolean(
    feedback.guestName ||
      feedback.roomNumber ||
      feedback.block ||
      (canViewContactInfo && (feedback.email || feedback.phone))
  );
  const kindTone = KIND_BADGE_TONES[feedback.kind] || "amber";

  const mainNarrativeNode = (
    <div className="space-y-4 sm:space-y-6">
      {/* Guest Remark */}
      <section aria-label="Feedback Message" className="space-y-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">
          Guest Remark
        </h2>
        <div className="whitespace-pre-wrap break-words rounded-[10px] border border-[var(--border-hairline)] border-l-[3px] border-l-[var(--staff-navy)]/30 bg-[var(--bg-subtle)]/70 p-3.5 text-[14px] leading-[1.65] text-[var(--text-primary)] sm:p-4 sm:text-[14.5px]">
          {feedback.message}
        </div>
      </section>

      {/* Guest Details */}
      <section
        aria-label="Guest Details"
        className="space-y-3 border-t border-[var(--border-hairline)] pt-5"
      >
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">
          Guest Details
        </h2>
        {!hasGuestInfo ? (
          <p className="text-[13.5px] italic text-[var(--text-tertiary)]">
            Anonymous guest (no identifying details provided).
          </p>
        ) : (
          <dl
            className={
              embedded
                ? "grid grid-cols-2 gap-x-4 gap-y-2.5 text-[13.5px]"
                : "grid grid-cols-1 gap-x-6 gap-y-3 text-[13.5px] sm:grid-cols-2"
            }
          >
            {feedback.guestName && (
              <div className={embedded ? "col-span-2 min-w-0" : "min-w-0"}>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                  Guest Name
                </dt>
                <dd className="mt-0.5 font-medium text-[var(--text-primary)] break-words">
                  {feedback.guestName}
                </dd>
              </div>
            )}
            {feedback.roomNumber && (
              <div className="min-w-0">
                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                  Room / Apartment
                </dt>
                <dd className="mt-0.5 font-medium text-[var(--text-primary)] break-words">
                  {feedback.roomNumber}
                </dd>
              </div>
            )}
            {feedback.block && (
              <div className="min-w-0">
                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                  Block
                </dt>
                <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                  {formatBlock(feedback.block)}
                </dd>
              </div>
            )}
            {canViewContactInfo && feedback.email && (
              <div className={embedded ? "col-span-2 min-w-0" : "min-w-0"}>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                  Email
                </dt>
                <dd className="mt-0.5 font-medium text-[var(--text-primary)] break-all sm:break-words">
                  {feedback.email}
                </dd>
              </div>
            )}
            {canViewContactInfo && feedback.phone && (
              <div className={embedded ? "col-span-2 min-w-0" : "min-w-0"}>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                  Phone
                </dt>
                <dd className="mt-0.5 font-medium text-[var(--text-primary)] tabular-nums">
                  {feedback.phone}
                </dd>
              </div>
            )}
          </dl>
        )}
      </section>

      {/* Activity History */}
      <section
        aria-label="Activity History"
        className="space-y-3 border-t border-[var(--border-hairline)] pt-5"
      >
        <div className="flex items-center gap-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">
            Activity History
          </h2>
          {activities.length > 0 && (
            <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 text-[10.5px] font-semibold text-[var(--text-tertiary)] tabular-nums">
              {activities.length}
            </span>
          )}
        </div>
        {activities.length === 0 ? (
          <p className="text-[13.5px] text-[var(--text-tertiary)]">No activity recorded yet.</p>
        ) : (
          <ol className="space-y-2.5">
            {activities.map((act) => {
              const isNote = act.action === "NOTE_ADDED";
              const label = FEEDBACK_ACTIVITY_LABELS[act.action] || act.action;
              const actorText = formatFeedbackActivityActor(act.actorLabel, act.actorRole);
              return (
                <li
                  key={act.id}
                  className={
                    isNote
                      ? "rounded-[10px] border border-[var(--staff-internal-border)] border-l-[3px] border-l-[var(--staff-internal-border-accent)] bg-[var(--staff-internal-bg)]/85 p-3.5 text-sm"
                      : "rounded-[8px] border border-[var(--border-hairline)]/85 bg-[var(--bg-subtle)]/45 px-3.5 py-2.5 text-sm"
                  }
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {isNote ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--staff-internal-border)] bg-[var(--staff-internal-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--staff-internal-text)]">
                          <LockIcon className="h-3 w-3 shrink-0" />
                          <span>{label}</span>
                        </span>
                      ) : (
                        <Badge tone="neutral" dot={false}>
                          {label}
                        </Badge>
                      )}
                      {act.fromStatus && act.toStatus && (
                        <span className="text-xs font-medium text-[var(--text-secondary)]">
                          {FEEDBACK_STATUS_LABELS[act.fromStatus] || act.fromStatus} &rarr;{" "}
                          {FEEDBACK_STATUS_LABELS[act.toStatus] || act.toStatus}
                        </span>
                      )}
                      {!act.fromStatus && act.toStatus && (
                        <span className="text-xs font-medium text-[var(--text-secondary)]">
                          {FEEDBACK_STATUS_LABELS[act.toStatus] || act.toStatus}
                        </span>
                      )}
                    </div>
                    {act.createdAt && (
                      <span className="text-[11.5px] text-[var(--text-tertiary)] tabular-nums">
                        {formatLagosDate(act.createdAt)}
                      </span>
                    )}
                  </div>

                  {actorText && (
                    <p
                      className={`mt-1 text-xs ${
                        isNote ? "text-[var(--staff-internal-text)]/90" : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {actorText}
                    </p>
                  )}

                  {act.note && (
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-[13.5px] leading-[1.55] text-[var(--text-primary)]">
                      {act.note}
                    </p>
                  )}

                  {isNote && (
                    <p className="mt-2 text-[11px] font-medium text-[var(--staff-internal-text)]">
                      Staff only · Never shown to guest
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );

  const workflowSidebarNode = (
    <div className="divide-y divide-[var(--border-hairline)]">
      {/* Status Management (only when role has permitted actions for current status) */}
      {actions.canManageStatus && (
        <section
          aria-label="Status Management"
          className={embedded ? "space-y-4 py-5" : "space-y-4 px-4 py-4 sm:px-6 sm:py-5"}
        >
          <div className="space-y-1">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">
              Status Management
            </h2>
            <p className="text-[12.5px] text-[var(--text-secondary)]">
              Status changes are recorded in the activity history and do not send emails to guests.
            </p>
          </div>

          <div className="space-y-1">
            <Textarea
              id="feedback-transition-note"
              label="Optional Transition Note"
              rows={3}
              maxLength={1500}
              value={transitionNote}
              disabled={mutating}
              onChange={(e) => {
                setTransitionNote(e.target.value);
                if (transitionNoteError) setTransitionNoteError("");
              }}
              aria-invalid={Boolean(transitionNoteError) || undefined}
              placeholder="Optional internal note for this status change (3–1500 characters if provided)..."
              className="text-base sm:text-[13.5px]!"
            />
            {transitionNoteError && (
              <p role="alert" className="text-xs font-medium text-[var(--semantic-error-text)]">
                {transitionNoteError}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {actions.nextStatus && (
              <Button
                variant="primary"
                size="md"
                loading={mutating}
                disabled={mutating}
                onClick={() => handleStatusMutation("ADVANCE", actions.nextStatus)}
              >
                {mutating ? "Updating..." : `Mark as ${actions.nextStatusLabel}`}
              </Button>
            )}

            {actions.canArchive && pendingConfirm !== "ARCHIVE" && (
              <Button
                variant="secondary"
                size="md"
                disabled={mutating}
                onClick={() => {
                  setPendingConfirm("ARCHIVE");
                }}
              >
                Archive Feedback
              </Button>
            )}

            {actions.canReopen && pendingConfirm !== "REOPEN" && (
              <Button
                variant="secondary"
                size="md"
                disabled={mutating}
                onClick={() => {
                  setPendingConfirm("REOPEN");
                }}
              >
                Reopen to New
              </Button>
            )}
          </div>

          {pendingConfirm === "ARCHIVE" && (
            <div
              role="region"
              aria-label="Confirm archive feedback"
              className="rounded-[10px] border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-bg)] p-3.5"
            >
              <p className="text-[13px] font-medium text-[var(--semantic-warning-text)]">
                Are you sure you want to archive this feedback?
              </p>
              <p className="mt-1 text-xs text-[var(--semantic-warning-text)]/90">
                Archived feedback remains readable and staff can still add internal notes, but only
                Management can reopen it.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  loading={mutating}
                  disabled={mutating}
                  onClick={() => handleStatusMutation("ARCHIVE")}
                >
                  {mutating ? "Archiving..." : "Confirm Archive"}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={mutating}
                  onClick={() => setPendingConfirm(null)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {pendingConfirm === "REOPEN" && (
            <div
              role="region"
              aria-label="Confirm reopen feedback"
              className="rounded-[10px] border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-bg)] p-3.5"
            >
              <p className="text-[13px] font-medium text-[var(--semantic-warning-text)]">
                Are you sure you want to reopen this archived feedback?
              </p>
              <p className="mt-1 text-xs text-[var(--semantic-warning-text)]/90">
                Reopening returns this feedback to New status so it can be reviewed again.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  loading={mutating}
                  disabled={mutating}
                  onClick={() => handleStatusMutation("REOPEN")}
                >
                  {mutating ? "Reopening..." : "Confirm Reopen"}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={mutating}
                  onClick={() => setPendingConfirm(null)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Internal Notes (all roles, including ARCHIVED) — unmistakable Warm Amber safety surface */}
      <section
        aria-label="Add Internal Note"
        className={
          embedded
            ? "space-y-4 py-5"
            : "space-y-4 px-4 py-4 sm:px-6 sm:py-5"
        }
      >
        <div className="space-y-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--staff-internal-text)]">
            Add Internal Note
          </h2>
          <p className="text-[12.5px] text-[var(--text-secondary)]">
            Internal notes are visible to staff only, are never sent to guests, and do not change
            feedback status.
          </p>
        </div>

        <div className="rounded-[10px] border border-[var(--staff-internal-border)] border-l-[3px] border-l-[var(--staff-internal-border-accent)] bg-[var(--staff-internal-bg)] px-3 py-2.5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--staff-internal-text)]">
            <LockIcon />
            <span>INTERNAL NOTE · STAFF ONLY</span>
          </p>
          <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--staff-internal-text-strong)]/90">
            Staff-only internal note — never shown or emailed to the guest.
          </p>
        </div>

        <form onSubmit={handleNoteSubmit} noValidate className="space-y-3">
          <div className="space-y-1">
            <Textarea
              id="feedback-internal-note"
              label="Internal Note"
              rows={3}
              value={internalNote}
              disabled={noteSubmitting}
              onChange={(e) => {
                setInternalNote(e.target.value);
                if (internalNoteError) setInternalNoteError("");
              }}
              aria-invalid={Boolean(internalNoteError) || undefined}
              placeholder="Record an internal staff note (3–1500 characters)..."
              className="text-base sm:text-[13.5px]! border-[var(--staff-internal-border)] hover:border-[var(--staff-internal-border-accent)] focus-visible:border-[var(--staff-internal-border-accent)]"
            />
            {internalNoteError && (
              <p role="alert" className="text-xs font-medium text-[var(--semantic-error-text)]">
                {internalNoteError}
              </p>
            )}
          </div>

          <Button
            type="submit"
            variant="internal"
            size="md"
            loading={noteSubmitting}
            disabled={noteSubmitting}
          >
            {noteSubmitting ? "Saving note..." : "Add Internal Note"}
          </Button>
        </form>
      </section>
    </div>
  );

  return (
    <div className={surfaceClasses}>
      {/* Unified Header — 3 clean tiers for both embedded and standalone views */}
      <header className="border-b border-[var(--border-hairline)] px-4 py-3.5 sm:px-6 sm:py-5">
        <div className="space-y-2.5">
          {/* Tier 1: Reference & Status + Embedded Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="inline-flex items-center rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                {feedback.reference}
              </span>
              <FeedbackStatusBadge status={feedback.status} />
            </div>

            {headerActions && (
              <div className="flex shrink-0 items-center gap-1.5">
                {headerActions}
              </div>
            )}
          </div>

          {/* Tier 2: Title */}
          {embedded ? (
            <h2 className="text-[17px] font-semibold leading-snug tracking-[-0.02em] text-[var(--text-primary)] sm:text-[20px] break-words">
              {FEEDBACK_KIND_LABELS[feedback.kind] || feedback.kind} &mdash; {feedback.topic}
            </h2>
          ) : (
            <h1 className="text-[17px] font-semibold leading-snug tracking-[-0.02em] text-[var(--text-primary)] sm:text-[20px] break-words">
              {FEEDBACK_KIND_LABELS[feedback.kind] || feedback.kind} &mdash; {feedback.topic}
            </h1>
          )}

          {/* Tier 3: Secondary Metadata & Rating */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-tertiary)]">
            <Badge tone={kindTone} dot={false}>
              {FEEDBACK_KIND_LABELS[feedback.kind] || feedback.kind}
            </Badge>
            {feedback.rating !== null &&
              feedback.rating !== undefined &&
              renderRatingStars(feedback.rating)}
            {feedback.createdAt && (
              <span className="tabular-nums">
                Submitted {formatLagosDate(feedback.createdAt)} (WAT)
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Body Layout: 2-column standalone vs single-column embedded */}
      {embedded ? (
        <div className="divide-y divide-[var(--border-hairline)] px-4 py-4 sm:px-5 sm:py-5">
          <div className="pb-5">{mainNarrativeNode}</div>
          {workflowSidebarNode}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] xl:divide-x xl:divide-[var(--border-hairline)]">
          <div className="min-w-0 p-4 sm:p-6 lg:p-7">{mainNarrativeNode}</div>
          <aside aria-label="Feedback workflow and internal notes" className="min-w-0 bg-[var(--bg-subtle)]/35">
            {workflowSidebarNode}
          </aside>
        </div>
      )}
    </div>
  );
}
