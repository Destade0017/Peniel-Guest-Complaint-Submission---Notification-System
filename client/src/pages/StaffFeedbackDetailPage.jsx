import { useEffect, useState } from "react";
import {
  addStaffFeedbackNote,
  archiveStaffFeedback,
  fetchStaffFeedbackDetail,
  reopenStaffFeedback,
  updateStaffFeedbackStatus,
} from "../api/feedback.js";
import {
  FEEDBACK_ACTIVITY_LABELS,
  FEEDBACK_KIND_LABELS,
  FEEDBACK_STATUS_LABELS,
  getAllowedFeedbackActions,
} from "../utils/feedbackConfig.js";
import { FeedbackStatusBadge } from "../components/FeedbackStatusBadge.jsx";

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
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm text-slate-500">Loading feedback details...</p>
      </section>
    );
  }

  if (notFound) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <button
          type="button"
          onClick={onBack}
          className="text-sm font-medium text-slate-700 hover:text-slate-900"
        >
          &larr; Back to Feedback
        </button>
        <div
          role="alert"
          className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          Feedback record not found. It may have been removed or the link may be invalid.
        </div>
      </section>
    );
  }

  if (loadError || !feedback) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <button
          type="button"
          onClick={onBack}
          className="text-sm font-medium text-slate-700 hover:text-slate-900"
        >
          &larr; Back to Feedback
        </button>
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span>{loadError || "Unable to load feedback details."}</span>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-semibold text-red-800 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      </section>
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
        <button
          type="button"
          onClick={onBack}
          className="text-sm font-medium text-slate-700 hover:text-slate-900"
        >
          &larr; Back to Feedback
        </button>
        <button
          type="button"
          onClick={onLogout}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Sign Out
        </button>
      </div>

      {/* Main feedback details */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <p className="font-mono text-sm font-bold text-slate-900">{feedback.reference}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded bg-amber-50 px-2 py-0.5 font-medium text-amber-900">
                {FEEDBACK_KIND_LABELS[feedback.kind] || feedback.kind}
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                {feedback.topic}
              </span>
              {feedback.rating !== null && feedback.rating !== undefined && (
                <span className="font-semibold text-amber-700">Rating: {feedback.rating}/5</span>
              )}
            </div>
            {feedback.createdAt && (
              <p className="mt-1.5 text-xs text-slate-500">
                Submitted {formatLagosDate(feedback.createdAt)} (WAT)
              </p>
            )}
          </div>
          <FeedbackStatusBadge status={feedback.status} />
        </div>

        <div className="mt-5">
          <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Feedback Message
          </h3>
          <div className="mt-2 whitespace-pre-wrap rounded-xl border border-slate-200 bg-stone-50 p-4 text-sm text-slate-800">
            {feedback.message}
          </div>
        </div>

        <div className="mt-5">
          <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Guest Details
          </h3>
          {!hasGuestInfo ? (
            <p className="mt-2 text-sm italic text-slate-500">
              Anonymous guest (no identifying details provided).
            </p>
          ) : (
            <dl className="mt-2 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              {feedback.guestName && (
                <div>
                  <dt className="text-xs text-slate-500">Guest Name</dt>
                  <dd className="font-medium text-slate-900">{feedback.guestName}</dd>
                </div>
              )}
              {feedback.roomNumber && (
                <div>
                  <dt className="text-xs text-slate-500">Room / Apartment</dt>
                  <dd className="font-medium text-slate-900">{feedback.roomNumber}</dd>
                </div>
              )}
              {feedback.block && (
                <div>
                  <dt className="text-xs text-slate-500">Block</dt>
                  <dd className="font-medium text-slate-900">{formatBlock(feedback.block)}</dd>
                </div>
              )}
              {canViewContactInfo && feedback.email && (
                <div>
                  <dt className="text-xs text-slate-500">Email</dt>
                  <dd className="font-medium text-slate-900">{feedback.email}</dd>
                </div>
              )}
              {canViewContactInfo && feedback.phone && (
                <div>
                  <dt className="text-xs text-slate-500">Phone</dt>
                  <dd className="font-medium text-slate-900">{feedback.phone}</dd>
                </div>
              )}
            </dl>
          )}
        </div>
      </section>

      {/* Status Management (only when role has permitted actions for current status) */}
      {actions.canManageStatus && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h3 className="text-base font-semibold text-slate-900">Status Management</h3>
          <p className="mt-1 text-xs text-slate-500">
            Status changes are recorded in the activity history and do not send emails to guests.
          </p>

          {actionError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {actionError}
            </div>
          )}

          {actionSuccess && (
            <div
              role="status"
              className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
            >
              {actionSuccess}
            </div>
          )}

          <div className="mt-4">
            <label
              htmlFor="feedback-transition-note"
              className="block text-sm font-medium text-slate-800"
            >
              Optional Transition Note
            </label>
            <textarea
              id="feedback-transition-note"
              rows={2}
              maxLength={1500}
              value={transitionNote}
              onChange={(e) => {
                setTransitionNote(e.target.value);
                if (transitionNoteError) setTransitionNoteError("");
              }}
              placeholder="Optional internal note for this status change (3–1500 characters if provided)..."
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
            {transitionNoteError && (
              <p className="mt-1 text-xs text-red-700">{transitionNoteError}</p>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            {actions.nextStatus && (
              <button
                type="button"
                disabled={mutating}
                onClick={() => handleStatusMutation("ADVANCE", actions.nextStatus)}
                className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {mutating ? "Updating..." : `Mark as ${actions.nextStatusLabel}`}
              </button>
            )}

            {actions.canArchive && pendingConfirm !== "ARCHIVE" && (
              <button
                type="button"
                disabled={mutating}
                onClick={() => {
                  setActionError("");
                  setActionSuccess("");
                  setPendingConfirm("ARCHIVE");
                }}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                Archive Feedback
              </button>
            )}

            {actions.canReopen && pendingConfirm !== "REOPEN" && (
              <button
                type="button"
                disabled={mutating}
                onClick={() => {
                  setActionError("");
                  setActionSuccess("");
                  setPendingConfirm("REOPEN");
                }}
                className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
              >
                Reopen to New
              </button>
            )}
          </div>

          {pendingConfirm === "ARCHIVE" && (
            <div
              role="region"
              aria-label="Confirm archive feedback"
              className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4"
            >
              <p className="text-sm font-medium text-amber-950">
                Are you sure you want to archive this feedback?
              </p>
              <p className="mt-1 text-xs text-amber-900">
                Archived feedback remains readable and staff can still add internal notes, but only
                Management can reopen it.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => handleStatusMutation("ARCHIVE")}
                  className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {mutating ? "Archiving..." : "Confirm Archive"}
                </button>
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => setPendingConfirm(null)}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {pendingConfirm === "REOPEN" && (
            <div
              role="region"
              aria-label="Confirm reopen feedback"
              className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4"
            >
              <p className="text-sm font-medium text-amber-950">
                Are you sure you want to reopen this archived feedback?
              </p>
              <p className="mt-1 text-xs text-amber-900">
                Reopening returns this feedback to New status so it can be reviewed again.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => handleStatusMutation("REOPEN")}
                  className="rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
                >
                  {mutating ? "Reopening..." : "Confirm Reopen"}
                </button>
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => setPendingConfirm(null)}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Activity History */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h3 className="text-base font-semibold text-slate-900">Activity History</h3>

        {activities.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No activity recorded yet.</p>
        ) : (
          <ol className="mt-4 space-y-3">
            {activities.map((act) => {
              const isNote = act.action === "NOTE_ADDED";
              const label = FEEDBACK_ACTIVITY_LABELS[act.action] || act.action;
              return (
                <li
                  key={act.id}
                  className={`rounded-xl border p-4 text-sm ${
                    isNote
                      ? "border-amber-200 bg-amber-50/60"
                      : "border-slate-200 bg-stone-50"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-semibold ${
                          isNote
                            ? "bg-amber-100 text-amber-900"
                            : "bg-slate-200 text-slate-800"
                        }`}
                      >
                        {label}
                      </span>
                      {act.fromStatus && act.toStatus && (
                        <span className="text-xs font-medium text-slate-700">
                          {FEEDBACK_STATUS_LABELS[act.fromStatus] || act.fromStatus} &rarr;{" "}
                          {FEEDBACK_STATUS_LABELS[act.toStatus] || act.toStatus}
                        </span>
                      )}
                      {!act.fromStatus && act.toStatus && (
                        <span className="text-xs font-medium text-slate-700">
                          {FEEDBACK_STATUS_LABELS[act.toStatus] || act.toStatus}
                        </span>
                      )}
                    </div>
                    {act.createdAt && (
                      <span className="text-xs text-slate-500">
                        {formatLagosDate(act.createdAt)}
                      </span>
                    )}
                  </div>

                  {(act.actorLabel || act.actorRole) && (
                    <p className="mt-1 text-xs text-slate-600">
                      By {act.actorLabel || "Staff"}
                      {act.actorRole ? ` (${act.actorRole})` : ""}
                    </p>
                  )}

                  {act.note && (
                    <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">{act.note}</p>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* Internal Notes (all roles, including ARCHIVED) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h3 className="text-base font-semibold text-slate-900">Add Internal Note</h3>
        <p className="mt-1 text-xs text-slate-500">
          Internal notes are visible to staff only, are never sent to guests, and do not change
          feedback status.
        </p>

        {noteError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {noteError}
          </div>
        )}

        {noteSuccess && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          >
            {noteSuccess}
          </div>
        )}

        <form onSubmit={handleNoteSubmit} className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="feedback-internal-note"
              className="block text-sm font-medium text-slate-800"
            >
              Internal Note
            </label>
            <textarea
              id="feedback-internal-note"
              rows={3}
              value={internalNote}
              onChange={(e) => {
                setInternalNote(e.target.value);
                if (internalNoteError) setInternalNoteError("");
              }}
              placeholder="Record an internal staff note (3–1500 characters)..."
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
            {internalNoteError && (
              <p className="mt-1 text-xs text-red-700">{internalNoteError}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={noteSubmitting}
            className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {noteSubmitting ? "Saving note..." : "Add Internal Note"}
          </button>
        </form>
      </section>
    </div>
  );
}
