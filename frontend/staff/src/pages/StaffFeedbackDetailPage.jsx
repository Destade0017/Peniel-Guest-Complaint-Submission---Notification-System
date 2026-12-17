import { useEffect, useState } from "react";
import {
  addStaffFeedbackNote,
  archiveStaffFeedback,
  fetchStaffFeedbackDetail,
  reopenStaffFeedback,
  updateStaffFeedbackStatus,
} from "../api/staffFeedback.js";
import {
  FEEDBACK_ACTIVITY_LABELS,
  FEEDBACK_KIND_LABELS,
  FEEDBACK_STATUS_LABELS,
  getAllowedFeedbackActions,
} from "../utils/feedbackConfig.js";
import { FeedbackStatusBadge } from "../components/FeedbackStatusBadge.jsx";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
  Textarea,
} from "@shared/components/ui/index.js";

const BLOCK_LABELS = Object.freeze({
  ELIM: "Elim",
  BETHANY: "Bethany",
  EBENEZER: "Ebenezer",
});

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

export function StaffFeedbackDetailPage({ token, user, feedbackId, onBack, onLogout }) {
  const [feedback, setFeedback] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [transitionNote, setTransitionNote] = useState("");
  const [transitionNoteError, setTransitionNoteError] = useState("");
  const [pendingConfirm, setPendingConfirm] = useState(null); // "ARCHIVE" | "REOPEN" | null
  const [mutating, setMutating] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");

  const [internalNote, setInternalNote] = useState("");
  const [internalNoteError, setInternalNoteError] = useState("");
  const [noteSubmitting, setNoteSubmitting] = useState(false);
  const [noteError, setNoteError] = useState("");
  const [noteSuccess, setNoteSuccess] = useState("");

  const canViewContactInfo = user?.role === "MANAGEMENT" || user?.role === "FRONT_DESK";

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setLoadError("");
    setPendingConfirm(null);
    setActionError("");
    setActionSuccess("");
    setNoteError("");
    setNoteSuccess("");

    fetchStaffFeedbackDetail(token, feedbackId)
      .then((data) => {
        if (cancelled) return;
        setFeedback(data);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 401) {
          onLogout?.();
          return;
        }
        if (err?.status === 404) {
          setNotFound(true);
          setFeedback(null);
          return;
        }
        setLoadError(err?.message || "Failed to load feedback details.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, feedbackId, reloadKey, onLogout]);

  async function refreshFeedbackSilently() {
    try {
      const latest = await fetchStaffFeedbackDetail(token, feedbackId);
      setFeedback(latest);
      setNotFound(false);
    } catch (err) {
      if (err?.status === 401) {
        onLogout?.();
      } else if (err?.status === 404) {
        setNotFound(true);
        setFeedback(null);
      }
    }
  }

  async function handleStatusMutation(kind, targetStatus = null) {
    if (mutating || !feedback) return;

    const noteCheck = validateOptionalTransitionNote(transitionNote);
    if (!noteCheck.valid) {
      setTransitionNoteError(noteCheck.error);
      return;
    }

    setMutating(true);
    setTransitionNoteError("");
    setActionError("");
    setActionSuccess("");

    try {
      let updated;
      if (kind === "ADVANCE") {
        updated = await updateStaffFeedbackStatus(token, feedback.id, {
          status: targetStatus,
          ...(noteCheck.note !== undefined ? { note: noteCheck.note } : {}),
        });
        setActionSuccess(
          `Status updated to ${FEEDBACK_STATUS_LABELS[updated.status] || updated.status}.`
        );
      } else if (kind === "ARCHIVE") {
        updated = await archiveStaffFeedback(token, feedback.id, {
          ...(noteCheck.note !== undefined ? { note: noteCheck.note } : {}),
        });
        setActionSuccess("Feedback has been archived.");
      } else if (kind === "REOPEN") {
        updated = await reopenStaffFeedback(token, feedback.id, {
          ...(noteCheck.note !== undefined ? { note: noteCheck.note } : {}),
        });
        setActionSuccess("Feedback has been reopened to New.");
      }

      if (updated) {
        setFeedback(updated);
      }
      setTransitionNote("");
      setPendingConfirm(null);
    } catch (err) {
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
        setActionError(
          "This feedback was updated by another staff member. The page has been synchronised with the latest version."
        );
        await refreshFeedbackSilently();
        return;
      }
      if (err?.status === 403) {
        setPendingConfirm(null);
        setActionError(err?.message || "You do not have permission to perform this action.");
        return;
      }
      if (err?.status === 400) {
        const fieldMsg = err?.errors?.note || err?.errors?.status;
        if (err?.errors?.note) setTransitionNoteError(err.errors.note);
        setActionError(fieldMsg || err?.message || "Please check your input and try again.");
        return;
      }
      setActionError(err?.message || "Could not update feedback status. Please try again.");
    } finally {
      setMutating(false);
    }
  }

  async function handleNoteSubmit(event) {
    event.preventDefault();
    if (noteSubmitting || !feedback) return;

    const trimmed = internalNote.trim();
    if (trimmed.length < 3) {
      setInternalNoteError("Internal note must be at least 3 characters.");
      return;
    }
    if (trimmed.length > 1500) {
      setInternalNoteError("Internal note must be 1500 characters or fewer.");
      return;
    }

    setNoteSubmitting(true);
    setInternalNoteError("");
    setNoteError("");
    setNoteSuccess("");

    try {
      await addStaffFeedbackNote(token, feedback.id, trimmed);
      setInternalNote("");
      setNoteSuccess("Internal note added.");
      await refreshFeedbackSilently();
    } catch (err) {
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
        setNoteError(err?.message || "You do not have permission to add notes.");
        return;
      }
      if (err?.status === 400) {
        const fieldMsg = err?.errors?.note;
        if (fieldMsg) setInternalNoteError(fieldMsg);
        setNoteError(fieldMsg || err?.message || "Please check your note and try again.");
        return;
      }
      setNoteError(err?.message || "Could not add internal note. Please try again.");
    } finally {
      setNoteSubmitting(false);
    }
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="space-y-4 pt-6" aria-busy="true">
          <p className="text-sm text-[var(--text-muted)]">Loading feedback details...</p>
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-24 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (notFound) {
    return (
      <Card>
        <CardContent className="space-y-4 pt-6">
          <Button variant="ghost" size="sm" onClick={onBack}>
            &larr; Back to Feedback
          </Button>
          <Alert tone="warning">
            Feedback record not found. It may have been removed or the link may be invalid.
          </Alert>
        </CardContent>
      </Card>
    );
  }

  if (loadError || !feedback) {
    return (
      <Card>
        <CardContent className="space-y-4 pt-6">
          <Button variant="ghost" size="sm" onClick={onBack}>
            &larr; Back to Feedback
          </Button>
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
        </CardContent>
      </Card>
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          &larr; Back to Feedback
        </Button>
      </div>

      {/* Main feedback details */}
      <Card>
        <CardHeader className="border-b border-[var(--border-hairline)] pb-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                {feedback.reference}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <Badge tone="amber" dot={false}>
                  {FEEDBACK_KIND_LABELS[feedback.kind] || feedback.kind}
                </Badge>
                <Badge tone="neutral" dot={false}>
                  {feedback.topic}
                </Badge>
                {feedback.rating !== null && feedback.rating !== undefined && (
                  <span className="font-semibold text-[var(--accent-amber-ink)]">
                    Rating: {feedback.rating}/5
                  </span>
                )}
              </div>
              {feedback.createdAt && (
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  Submitted {formatLagosDate(feedback.createdAt)} (WAT)
                </p>
              )}
            </div>
            <FeedbackStatusBadge status={feedback.status} />
          </div>
        </CardHeader>

        <CardContent className="space-y-6 pt-5">
          <div>
            <h3 className="text-[11px] font-semibold tracking-[0.08em] text-[var(--text-muted)] uppercase">
              Feedback Message
            </h3>
            <div className="mt-2 whitespace-pre-wrap rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 p-4 text-sm leading-relaxed text-[var(--text-primary)]">
              {feedback.message}
            </div>
          </div>

          <div>
            <h3 className="text-[11px] font-semibold tracking-[0.08em] text-[var(--text-muted)] uppercase">
              Guest Details
            </h3>
            {!hasGuestInfo ? (
              <p className="mt-2 text-sm italic text-[var(--text-muted)]">
                Anonymous guest (no identifying details provided).
              </p>
            ) : (
              <dl className="mt-2 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                {feedback.guestName && (
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">Guest Name</dt>
                    <dd className="font-medium text-[var(--text-primary)]">{feedback.guestName}</dd>
                  </div>
                )}
                {feedback.roomNumber && (
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">Room / Apartment</dt>
                    <dd className="font-medium text-[var(--text-primary)]">
                      {feedback.roomNumber}
                    </dd>
                  </div>
                )}
                {feedback.block && (
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">Block</dt>
                    <dd className="font-medium text-[var(--text-primary)]">
                      {formatBlock(feedback.block)}
                    </dd>
                  </div>
                )}
                {canViewContactInfo && feedback.email && (
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">Email</dt>
                    <dd className="font-medium text-[var(--text-primary)] break-all">
                      {feedback.email}
                    </dd>
                  </div>
                )}
                {canViewContactInfo && feedback.phone && (
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">Phone</dt>
                    <dd className="font-medium text-[var(--text-primary)]">{feedback.phone}</dd>
                  </div>
                )}
              </dl>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Status Management (only when role has permitted actions for current status) */}
      {actions.canManageStatus && (
        <Card>
          <CardHeader className="border-b border-[var(--border-hairline)] pb-4">
            <CardTitle as="h3" className="text-base">
              Status Management
            </CardTitle>
            <CardDescription>
              Status changes are recorded in the activity history and do not send emails to guests.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4 pt-5">
            {actionError && <Alert tone="error">{actionError}</Alert>}
            {actionSuccess && <Alert tone="success">{actionSuccess}</Alert>}

            <div className="space-y-1">
              <Textarea
                id="feedback-transition-note"
                label="Optional Transition Note"
                rows={2}
                maxLength={1500}
                value={transitionNote}
                onChange={(e) => {
                  setTransitionNote(e.target.value);
                  if (transitionNoteError) setTransitionNoteError("");
                }}
                aria-invalid={Boolean(transitionNoteError) || undefined}
                placeholder="Optional internal note for this status change (3–1500 characters if provided)..."
              />
              {transitionNoteError && (
                <p className="text-xs font-medium text-[var(--semantic-error-text)]">
                  {transitionNoteError}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-3">
              {actions.nextStatus && (
                <Button
                  variant="primary"
                  size="md"
                  loading={mutating}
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
                    setActionError("");
                    setActionSuccess("");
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
                    setActionError("");
                    setActionSuccess("");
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
                className="rounded-xl border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-bg)] p-4"
              >
                <p className="text-sm font-medium text-[var(--semantic-warning-text)]">
                  Are you sure you want to archive this feedback?
                </p>
                <p className="mt-1 text-xs text-[var(--semantic-warning-text)]/90">
                  Archived feedback remains readable and staff can still add internal notes, but
                  only Management can reopen it.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    loading={mutating}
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
                className="rounded-xl border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-bg)] p-4"
              >
                <p className="text-sm font-medium text-[var(--semantic-warning-text)]">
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
          </CardContent>
        </Card>
      )}

      {/* Activity History */}
      <Card>
        <CardHeader className="border-b border-[var(--border-hairline)] pb-4">
          <CardTitle as="h3" className="text-base">
            Activity History
          </CardTitle>
        </CardHeader>

        <CardContent className="pt-5">
          {activities.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No activity recorded yet.</p>
          ) : (
            <ol className="space-y-3">
              {activities.map((act) => {
                const isNote = act.action === "NOTE_ADDED";
                const label = FEEDBACK_ACTIVITY_LABELS[act.action] || act.action;
                return (
                  <li
                    key={act.id}
                    className={`rounded-xl border p-4 text-sm ${
                      isNote
                        ? "border-[var(--accent-amber-ink)]/25 bg-[var(--accent-amber-tint)]/70"
                        : "border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={isNote ? "amber" : "neutral"} dot={false}>
                          {label}
                        </Badge>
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
                        <span className="text-xs text-[var(--text-muted)]">
                          {formatLagosDate(act.createdAt)}
                        </span>
                      )}
                    </div>

                    {(act.actorLabel || act.actorRole) && (
                      <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                        By {act.actorLabel || "Staff"}
                        {act.actorRole ? ` (${act.actorRole})` : ""}
                      </p>
                    )}

                    {act.note && (
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-primary)]">
                        {act.note}
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </CardContent>
      </Card>

      {/* Internal Notes (all roles, including ARCHIVED) */}
      <Card>
        <CardHeader className="border-b border-[var(--border-hairline)] pb-4">
          <CardTitle as="h3" className="text-base">
            Add Internal Note
          </CardTitle>
          <CardDescription>
            Internal notes are visible to staff only, are never sent to guests, and do not change
            feedback status.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4 pt-5">
          {noteError && <Alert tone="error">{noteError}</Alert>}
          {noteSuccess && <Alert tone="success">{noteSuccess}</Alert>}

          <form onSubmit={handleNoteSubmit} className="space-y-3">
            <div className="space-y-1">
              <Textarea
                id="feedback-internal-note"
                label="Internal Note"
                rows={3}
                value={internalNote}
                onChange={(e) => {
                  setInternalNote(e.target.value);
                  if (internalNoteError) setInternalNoteError("");
                }}
                aria-invalid={Boolean(internalNoteError) || undefined}
                placeholder="Record an internal staff note (3–1500 characters)..."
              />
              {internalNoteError && (
                <p className="text-xs font-medium text-[var(--semantic-error-text)]">
                  {internalNoteError}
                </p>
              )}
            </div>

            <Button type="submit" variant="primary" size="md" loading={noteSubmitting}>
              {noteSubmitting ? "Saving note..." : "Add Internal Note"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
