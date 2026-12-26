import { useId, useMemo, useRef, useState } from "react";
import { formatDepartmentLabel } from "../../pages/StaffDashboardPage.jsx";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Select,
  Textarea,
} from "@shared/components/ui/index.js";

const UPDATE_KIND_OPTIONS = Object.freeze([
  { value: "NOTE", label: "Note" },
  { value: "ACTION_TAKEN", label: "Action Taken" },
  { value: "PROGRESS", label: "Progress" },
]);

const UPDATE_KIND_LABELS = Object.freeze(
  Object.fromEntries(UPDATE_KIND_OPTIONS.map((k) => [k.value, k.label]))
);

const STATUS_LABELS = Object.freeze({
  SUBMITTED: "Submitted",
  ASSIGNED: "Assigned",
  IN_PROGRESS: "In Progress",
  RESOLUTION_SUBMITTED: "Resolution Submitted",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
  REJECTED: "Rejected",
});

const RESOLUTION_TONES = Object.freeze({
  PENDING: "warning",
  APPROVED: "success",
  RETURNED: "error",
});

const DEDUPE_WINDOW_MS = 5000;

const EVENT_TYPE_PRIORITY = Object.freeze({
  "escalation-acknowledged": 90,
  "escalation-requested": 80,
  "resolution-reviewed": 70,
  "resolution-submitted": 60,
  comm: 50,
  "update-guest-visible": 45,
  "update-internal-historical": 40,
  status: 30,
  assignment: 20,
  "complaint-submitted": 10,
});

const EMPTY_MESSAGES = Object.freeze({
  all: "No activity recorded yet.",
  workflow: "No workflow events recorded yet.",
  escalations: "No formal escalation events recorded yet.",
  comms: "No guest emails sent yet.",
  updates: "No tracking updates or historical notes recorded yet.",
  resolutions: "No resolution proposals submitted yet.",
});

function formatStatusLabel(status) {
  if (!status) return "";
  return STATUS_LABELS[status] || String(status).replace(/_/g, " ");
}

function parseTimestampMs(iso) {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

function formatDateTime(iso) {
  const ms = parseTimestampMs(iso);
  if (ms === null) return "—";
  const d = new Date(ms);
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isManagementAttentionUpdate(update) {
  return (
    update?.authorRole === "FRONT_DESK" &&
    typeof update?.message === "string" &&
    update.message.startsWith("[Management Attention Request]")
  );
}

function withinDedupeWindow(aMs, bMs) {
  return aMs !== null && bMs !== null && Math.abs(aMs - bMs) <= DEDUPE_WINDOW_MS;
}

function findClosestUnmatched(candidates, targetMs, matchedIds) {
  if (targetMs === null) return null;
  let best = null;
  let bestDiff = Infinity;
  for (const candidate of candidates) {
    if (matchedIds.has(candidate.id)) continue;
    if (!withinDedupeWindow(candidate.timestampMs, targetMs)) continue;
    const diff = Math.abs(candidate.timestampMs - targetMs);
    if (diff < bestDiff) {
      best = candidate;
      bestDiff = diff;
    }
  }
  return best;
}

function compareTimelineEvents(a, b) {
  const aDated = a.timestampMs !== null;
  const bDated = b.timestampMs !== null;
  if (aDated !== bDated) return aDated ? -1 : 1;
  if (aDated && bDated && a.timestampMs !== b.timestampMs) {
    return b.timestampMs - a.timestampMs;
  }
  const aPriority = EVENT_TYPE_PRIORITY[a.type] ?? 0;
  const bPriority = EVENT_TYPE_PRIORITY[b.type] ?? 0;
  if (aPriority !== bPriority) {
    return bPriority - aPriority;
  }
  return String(b.id).localeCompare(String(a.id));
}

function getEventDotClass(event) {
  switch (event.type) {
    case "complaint-submitted":
      return "bg-[var(--semantic-neutral-solid)]";
    case "assignment":
      return "bg-[var(--staff-navy)]";
    case "status":
      if (event.toStatus === "CLOSED" || event.toStatus === "RESOLVED") {
        return "bg-[var(--semantic-success-solid)]";
      }
      if (event.toStatus === "REJECTED") {
        return "bg-[var(--semantic-error-solid)]";
      }
      return "bg-[var(--staff-navy)]";
    case "resolution-submitted":
      if (!event.hasSeparateReview && event.resolutionStatus === "APPROVED") {
        return "bg-[var(--semantic-success-solid)]";
      }
      if (!event.hasSeparateReview && event.resolutionStatus === "RETURNED") {
        return "bg-[var(--semantic-error-solid)]";
      }
      return "bg-[var(--staff-navy)]";
    case "resolution-reviewed":
      return event.resolutionStatus === "APPROVED"
        ? "bg-[var(--semantic-success-solid)]"
        : "bg-[var(--semantic-error-solid)]";
    case "update-guest-visible":
    case "comm":
      return "bg-[var(--staff-external-border-accent)]";
    case "update-internal-historical":
      return "bg-[var(--staff-internal-border-accent)]";
    case "escalation-requested":
      return "bg-[var(--semantic-error-solid)]";
    case "escalation-acknowledged":
      return "bg-[var(--semantic-success-solid)]";
    default:
      return "bg-[var(--semantic-neutral-solid)]";
  }
}

/**
 * Pure mapper converting authorised fields of the existing complaint detail API
 * payload into a deduplicated, newest-first list of genuine timeline events.
 *
 * Strictly enforces role boundaries: DEPARTMENT only ever reads `updates` and
 * `resolutions` — never `statusHistory`, `assignments`, escalations,
 * `communications`, or `createdAt`.
 */
export function buildTimelineEvents(complaint, userRole) {
  if (!complaint || typeof complaint !== "object") return [];

  const isFullReadRole = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
  const events = [];
  const seenIds = new Set();

  function pushEvent(ev) {
    if (!ev || seenIds.has(ev.id)) return;
    seenIds.add(ev.id);
    events.push(ev);
  }

  // 1. Complaint updates (exclude Front Desk Management Attention Requests)
  const rawUpdates = Array.isArray(complaint.updates) ? complaint.updates : [];
  for (let i = 0; i < rawUpdates.length; i += 1) {
    const u = rawUpdates[i];
    if (!u || isManagementAttentionUpdate(u)) continue;
    const timestampMs = parseTimestampMs(u.createdAt);
    const isGuestVisible = u.visibility === "GUEST_VISIBLE";
    const id = u.id
      ? `update-${u.id}`
      : `update-${u.createdAt || "nodate"}-${u.authorRole || "staff"}-${i}`;
    pushEvent({
      id,
      type: isGuestVisible ? "update-guest-visible" : "update-internal-historical",
      category: isFullReadRole ? "workflow" : "updates",
      timestamp: timestampMs !== null ? u.createdAt : null,
      timestampMs,
      actor: u.authorLabel || u.authorRole || "Staff",
      visibility: u.visibility,
      kind: u.kind || null,
      message: u.message || "",
    });
  }

  // 2. Resolutions (separate review event only when reviewedAt is a valid timestamp)
  const resolutionSubmitEvents = [];
  const resolutionReviewEvents = [];
  const rawResolutions = Array.isArray(complaint.resolutions) ? complaint.resolutions : [];
  for (let i = 0; i < rawResolutions.length; i += 1) {
    const res = rawResolutions[i];
    if (!res) continue;
    const submittedMs = parseTimestampMs(res.submittedAt);
    const reviewedMs = parseTimestampMs(res.reviewedAt);
    const hasGenuineReviewEvent =
      reviewedMs !== null && (res.status === "APPROVED" || res.status === "RETURNED");
    const baseKey = res.id || `${res.submittedAt || "nodate"}-${i}`;

    const submitEvent = {
      id: `resolution-submit-${baseKey}`,
      type: "resolution-submitted",
      category: isFullReadRole ? "workflow" : "resolutions",
      timestamp: submittedMs !== null ? res.submittedAt : null,
      timestampMs: submittedMs,
      actor: res.submittedByLabel || "Department",
      summary: res.summary || "",
      resolutionStatus: res.status || "PENDING",
      hasSeparateReview: hasGenuineReviewEvent,
      reviewedByLabel: hasGenuineReviewEvent ? null : res.reviewedByLabel || null,
      reviewNote: hasGenuineReviewEvent ? null : res.reviewNote || null,
      statusTransition: null,
    };
    resolutionSubmitEvents.push(submitEvent);
    pushEvent(submitEvent);

    if (hasGenuineReviewEvent) {
      const reviewEvent = {
        id: `resolution-review-${baseKey}`,
        type: "resolution-reviewed",
        category: isFullReadRole ? "workflow" : "resolutions",
        timestamp: res.reviewedAt,
        timestampMs: reviewedMs,
        actor: res.reviewedByLabel || "Management",
        resolutionStatus: res.status,
        reviewNote: res.reviewNote || null,
        statusTransition: null,
      };
      resolutionReviewEvents.push(reviewEvent);
      pushEvent(reviewEvent);
    }
  }

  if (isFullReadRole) {
    // 3. Assignments (one event per assignment row; never fabricate ended events)
    const assignmentEvents = [];
    const rawAssignments = Array.isArray(complaint.assignments) ? complaint.assignments : [];
    for (let i = 0; i < rawAssignments.length; i += 1) {
      const a = rawAssignments[i];
      if (!a) continue;
      const assignedMs = parseTimestampMs(a.assignedAt);
      const id = a.id
        ? `assignment-${a.id}`
        : `assignment-${a.toDepartmentKey || "dept"}-${a.assignedAt || "nodate"}-${i}`;
      const assignmentEvent = {
        id,
        type: "assignment",
        category: "workflow",
        timestamp: assignedMs !== null ? a.assignedAt : null,
        timestampMs: assignedMs,
        actor: a.assignedByLabel || "Management",
        fromDepartmentKey: a.fromDepartmentKey || null,
        toDepartmentKey: a.toDepartmentKey || null,
        reason: a.reason || null,
        isActive: !a.endedAt,
        statusTransition: null,
      };
      assignmentEvents.push(assignmentEvent);
      pushEvent(assignmentEvent);
    }

    // 4. Status history (deduplicate paired transaction records within 5s window)
    const rawStatusHistory = Array.isArray(complaint.statusHistory)
      ? complaint.statusHistory
      : [];
    const hasInitialSubmissionInStatusHistory = rawStatusHistory.some(
      (entry) => entry && !entry.fromStatus && entry.toStatus === "SUBMITTED"
    );

    const matchedAssignmentIds = new Set();
    const matchedResolutionSubmitIds = new Set();
    const matchedResolutionReviewIds = new Set();

    for (let i = 0; i < rawStatusHistory.length; i += 1) {
      const entry = rawStatusHistory[i];
      if (!entry) continue;
      const entryMs = parseTimestampMs(entry.createdAt);

      if (entry.toStatus === "ASSIGNED") {
        const matchedAssignment = findClosestUnmatched(
          assignmentEvents,
          entryMs,
          matchedAssignmentIds
        );
        if (matchedAssignment) {
          matchedAssignmentIds.add(matchedAssignment.id);
          matchedAssignment.statusTransition = {
            fromStatus: entry.fromStatus || null,
            toStatus: entry.toStatus,
          };
          continue;
        }
      }

      if (entry.toStatus === "RESOLUTION_SUBMITTED") {
        const matchedSubmit = findClosestUnmatched(
          resolutionSubmitEvents,
          entryMs,
          matchedResolutionSubmitIds
        );
        if (matchedSubmit) {
          matchedResolutionSubmitIds.add(matchedSubmit.id);
          matchedSubmit.statusTransition = {
            fromStatus: entry.fromStatus || null,
            toStatus: entry.toStatus,
          };
          continue;
        }
      }

      if (entry.fromStatus === "RESOLUTION_SUBMITTED" && entry.toStatus === "CLOSED") {
        const approvedCandidates = resolutionReviewEvents.filter(
          (ev) => ev.resolutionStatus === "APPROVED"
        );
        const matchedReview = findClosestUnmatched(
          approvedCandidates,
          entryMs,
          matchedResolutionReviewIds
        );
        if (matchedReview) {
          matchedResolutionReviewIds.add(matchedReview.id);
          matchedReview.statusTransition = {
            fromStatus: entry.fromStatus,
            toStatus: entry.toStatus,
          };
          continue;
        }
      }

      if (entry.fromStatus === "RESOLUTION_SUBMITTED" && entry.toStatus === "IN_PROGRESS") {
        const returnedCandidates = resolutionReviewEvents.filter(
          (ev) => ev.resolutionStatus === "RETURNED"
        );
        const matchedReview = findClosestUnmatched(
          returnedCandidates,
          entryMs,
          matchedResolutionReviewIds
        );
        if (matchedReview) {
          matchedResolutionReviewIds.add(matchedReview.id);
          matchedReview.statusTransition = {
            fromStatus: entry.fromStatus,
            toStatus: entry.toStatus,
          };
          continue;
        }
      }

      const isInitialSubmission = !entry.fromStatus && entry.toStatus === "SUBMITTED";
      const id = entry.id
        ? `status-${entry.id}`
        : `status-${entry.toStatus || "state"}-${entry.createdAt || "nodate"}-${i}`;
      pushEvent({
        id,
        type: isInitialSubmission ? "complaint-submitted" : "status",
        category: "workflow",
        timestamp: entryMs !== null ? entry.createdAt : null,
        timestampMs: entryMs,
        actor: entry.changedByLabel || entry.changedByRole || "System",
        fromStatus: entry.fromStatus || null,
        toStatus: entry.toStatus || null,
        note: entry.note || null,
      });
    }

    // 5. Fallback complaint submission event from complaint.createdAt
    const createdAtMs = parseTimestampMs(complaint.createdAt);
    if (!hasInitialSubmissionInStatusHistory && createdAtMs !== null) {
      pushEvent({
        id: `complaint-submitted-${complaint.id || complaint.reference || "root"}`,
        type: "complaint-submitted",
        category: "workflow",
        timestamp: complaint.createdAt,
        timestampMs: createdAtMs,
        actor: "Guest",
        fromStatus: null,
        toStatus: "SUBMITTED",
        note: null,
      });
    }

    // 6. Formal escalations (only valid timestamps; never confuse attention requests)
    const escReqMs = parseTimestampMs(complaint.escalationRequestedAt);
    if (escReqMs !== null) {
      pushEvent({
        id: `escalation-requested-${complaint.id || "case"}-${complaint.escalationRequestedAt}`,
        type: "escalation-requested",
        category: "escalations",
        timestamp: complaint.escalationRequestedAt,
        timestampMs: escReqMs,
        reason: complaint.escalationReason || null,
      });
    }

    const escAckMs = parseTimestampMs(complaint.escalationAcknowledgedAt);
    if (escAckMs !== null) {
      pushEvent({
        id: `escalation-acknowledged-${complaint.id || "case"}-${complaint.escalationAcknowledgedAt}`,
        type: "escalation-acknowledged",
        category: "escalations",
        timestamp: complaint.escalationAcknowledgedAt,
        timestampMs: escAckMs,
      });
    }

    // 7. Guest communications (GuestCommunication only; never store or render toEmail)
    const rawComms = Array.isArray(complaint.communications) ? complaint.communications : [];
    for (let i = 0; i < rawComms.length; i += 1) {
      const comm = rawComms[i];
      if (!comm) continue;
      const commMs = parseTimestampMs(comm.createdAt);
      const id = comm.id
        ? `comm-${comm.id}`
        : `comm-${comm.createdAt || "nodate"}-${String(comm.subject || "").slice(0, 20)}-${i}`;
      pushEvent({
        id,
        type: "comm",
        category: "comms",
        timestamp: commMs !== null ? comm.createdAt : null,
        timestampMs: commMs,
        actor: comm.sentByLabel || comm.sentByRole || "Staff",
        subject: typeof comm.subject === "string" ? comm.subject : "",
      });
    }
  }

  return events.sort(compareTimelineEvents);
}

function TimelineEventRow({ event, isLast }) {
  const dotClass = getEventDotClass(event);
  const formattedTime = formatDateTime(event.timestamp);
  const hasValidTime = event.timestampMs !== null;

  function renderDescription() {
    switch (event.type) {
      case "complaint-submitted":
        return (
          <span>
            <strong className="font-medium text-[var(--text-primary)]">Complaint submitted</strong>
            {event.actor && event.actor !== "Guest" ? ` · ${event.actor}` : ""}
          </span>
        );

      case "assignment": {
        const isReassignment = Boolean(event.fromDepartmentKey);
        const targetLabel = formatDepartmentLabel(event.toDepartmentKey);
        const fromLabel = isReassignment ? formatDepartmentLabel(event.fromDepartmentKey) : null;
        return (
          <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span>
              <strong className="font-medium text-[var(--text-primary)]">{event.actor}</strong>{" "}
              {isReassignment
                ? `reassigned from ${fromLabel} to ${targetLabel}`
                : `assigned to ${targetLabel}`}
            </span>
            {event.statusTransition?.toStatus && (
              <span className="text-[12px] text-[var(--text-tertiary)]">
                · Status set to {formatStatusLabel(event.statusTransition.toStatus)}
              </span>
            )}
            <Badge tone={event.isActive ? "sage" : "neutral"} dot={false}>
              {event.isActive ? "Active" : "Ended"}
            </Badge>
          </span>
        );
      }

      case "status":
        return (
          <span>
            <strong className="font-medium text-[var(--text-primary)]">{event.actor}</strong>{" "}
            {event.fromStatus
              ? `changed status from ${formatStatusLabel(event.fromStatus)} to ${formatStatusLabel(event.toStatus)}`
              : `set status to ${formatStatusLabel(event.toStatus)}`}
          </span>
        );

      case "resolution-submitted":
        return (
          <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span>
              <strong className="font-medium text-[var(--text-primary)]">{event.actor}</strong>{" "}
              submitted a proposed resolution
            </span>
            <Badge tone={RESOLUTION_TONES[event.resolutionStatus] || "neutral"} dot={false}>
              {event.resolutionStatus}
            </Badge>
          </span>
        );

      case "resolution-reviewed": {
        const isApproved = event.resolutionStatus === "APPROVED";
        return (
          <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span>
              <strong className="font-medium text-[var(--text-primary)]">{event.actor}</strong>{" "}
              {isApproved ? "approved resolution" : "returned resolution for revision"}
            </span>
            {event.statusTransition?.toStatus && (
              <span className="text-[12px] text-[var(--text-tertiary)]">
                · Status set to {formatStatusLabel(event.statusTransition.toStatus)}
              </span>
            )}
          </span>
        );
      }

      case "update-guest-visible":
        return (
          <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span>
              <strong className="font-medium text-[var(--text-primary)]">{event.actor}</strong>{" "}
              posted a guest-visible update
            </span>
            <Badge
              tone="info"
              dot={false}
              className="border-[var(--staff-external-border)] bg-[var(--staff-external-bg)] text-[var(--staff-external-text)]"
            >
              Guest Visible
            </Badge>
            {event.kind && (
              <Badge tone="neutral" dot={false}>
                {UPDATE_KIND_LABELS[event.kind] || event.kind}
              </Badge>
            )}
          </span>
        );

      case "update-internal-historical":
        return (
          <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span>
              <strong className="font-medium text-[var(--text-primary)]">{event.actor}</strong>{" "}
              recorded a historical internal note
            </span>
            <Badge
              tone="warning"
              dot={false}
              className="border-[var(--staff-internal-border)] bg-[var(--staff-internal-bg)] text-[var(--staff-internal-text)]"
            >
              Historical Internal Note
            </Badge>
            {event.kind && (
              <Badge tone="neutral" dot={false}>
                {UPDATE_KIND_LABELS[event.kind] || event.kind}
              </Badge>
            )}
          </span>
        );

      case "escalation-requested":
        return (
          <span>
            <strong className="font-medium text-[var(--text-primary)]">
              Formal escalation requested
            </strong>
          </span>
        );

      case "escalation-acknowledged":
        return (
          <span>
            <strong className="font-medium text-[var(--text-primary)]">
              Formal escalation acknowledged
            </strong>
          </span>
        );

      case "comm":
        return (
          <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span>
              <strong className="font-medium text-[var(--text-primary)]">{event.actor}</strong>{" "}
              sent a guest email
            </span>
            <span className="inline-flex items-center rounded-full border border-[var(--staff-external-border)] bg-[var(--staff-external-bg)] px-2 py-0.5 text-[11px] font-medium leading-none text-[var(--staff-external-text)]">
              Guest Email
            </span>
          </span>
        );

      default:
        return <span>{event.actor || "Activity event"}</span>;
    }
  }

  function renderDetails() {
    switch (event.type) {
      case "complaint-submitted":
      case "status":
        return event.note ? (
          <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap break-words">
            {event.note}
          </p>
        ) : null;

      case "assignment":
        return event.reason ? (
          <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap break-words">
            {event.reason}
          </p>
        ) : null;

      case "resolution-submitted":
        return (
          <div className="mt-1 space-y-1">
            {event.summary && (
              <p className="text-[13px] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap break-words">
                {event.summary}
              </p>
            )}
            {!event.hasSeparateReview && event.reviewNote && (
              <p className="text-[12.5px] leading-relaxed text-[var(--text-secondary)] break-words">
                <strong className="font-medium text-[var(--text-primary)]">
                  {event.reviewedByLabel || "Management"}:
                </strong>{" "}
                {event.reviewNote}
              </p>
            )}
          </div>
        );

      case "resolution-reviewed":
        return event.reviewNote ? (
          <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap break-words">
            {event.reviewNote}
          </p>
        ) : null;

      case "update-guest-visible":
        return (
          <div className="mt-1 space-y-1">
            {event.message && (
              <p className="text-[13px] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap break-words">
                {event.message}
              </p>
            )}
            <p className="text-[11px] font-medium text-[var(--staff-external-text)]">
              Visible on guest tracking page
            </p>
          </div>
        );

      case "update-internal-historical":
        return (
          <div className="mt-1 space-y-1">
            {event.message && (
              <p className="text-[13px] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap break-words">
                {event.message}
              </p>
            )}
            <p className="text-[11px] font-medium text-[var(--staff-internal-text)]">
              Historical staff note · Read only · Never shown to guest
            </p>
          </div>
        );

      case "escalation-requested":
        return event.reason ? (
          <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap break-words">
            {event.reason}
          </p>
        ) : null;

      case "comm":
        return event.subject ? (
          <p className="mt-1 text-[13px] leading-relaxed text-[var(--staff-external-text)] break-words">
            Subject: {event.subject}
          </p>
        ) : null;

      default:
        return null;
    }
  }

  return (
    <li className="relative flex items-start gap-3 py-3 first:pt-1 last:pb-1">
      <div className="relative flex w-2.5 shrink-0 justify-center self-stretch">
        {!isLast && (
          <span
            aria-hidden="true"
            className="absolute bottom-[-18px] top-[16px] w-px bg-[var(--border-hairline)]"
          />
        )}
        <span
          aria-hidden="true"
          className={`relative mt-[6px] h-2 w-2 rounded-full ${dotClass}`}
        />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
          <div className="min-w-0 flex-1 text-[13.5px] leading-snug text-[var(--text-primary)] break-words">
            {renderDescription()}
          </div>
          {hasValidTime ? (
            <time
              dateTime={event.timestamp}
              className="shrink-0 text-[12px] leading-snug text-[var(--text-tertiary)] tabular-nums sm:text-right"
            >
              {formattedTime}
            </time>
          ) : (
            <span className="shrink-0 text-[12px] leading-snug text-[var(--text-tertiary)] tabular-nums sm:text-right">
              {formattedTime}
            </span>
          )}
        </div>
        {renderDetails()}
      </div>
    </li>
  );
}

export function ComplaintTimelinePanel({
  complaint,
  userRole,
  busyAction,
  noteFieldErrors = {},
  embedded = false,
  onAddUpdate,
}) {
  const isFullReadRole = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
  const isBusy = Boolean(busyAction);

  const baseId = useId();
  const composerPanelId = `${baseId}-composer`;
  const tabRefs = useRef({});

  const [activeTab, setActiveTab] = useState("all");
  const [composerOpen, setComposerOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState("NOTE");
  const [localErrors, setLocalErrors] = useState({});

  const allEvents = useMemo(
    () => buildTimelineEvents(complaint, userRole),
    [complaint, userRole]
  );

  const tabs = useMemo(() => {
    if (isFullReadRole) {
      return [
        { id: "all", label: "All", count: allEvents.length },
        {
          id: "workflow",
          label: "Workflow",
          count: allEvents.filter((e) => e.category === "workflow").length,
        },
        {
          id: "escalations",
          label: "Escalations",
          count: allEvents.filter((e) => e.category === "escalations").length,
        },
        {
          id: "comms",
          label: "Comms",
          count: allEvents.filter((e) => e.category === "comms").length,
        },
      ];
    }

    return [
      { id: "all", label: "All", count: allEvents.length },
      {
        id: "updates",
        label: "Updates",
        count: allEvents.filter((e) => e.category === "updates").length,
      },
      {
        id: "resolutions",
        label: "Resolutions",
        count: allEvents.filter((e) => e.category === "resolutions").length,
      },
    ];
  }, [allEvents, isFullReadRole]);

  const effectiveTab = tabs.some((t) => t.id === activeTab) ? activeTab : "all";
  const visibleEvents =
    effectiveTab === "all"
      ? allEvents
      : allEvents.filter((e) => e.category === effectiveTab);

  function handleTabKeyDown(event) {
    const currentIndex = tabs.findIndex((t) => t.id === effectiveTab);
    if (currentIndex === -1) return;

    let nextIndex = -1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (currentIndex + 1) % tabs.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    }

    if (nextIndex === -1) return;
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    setActiveTab(nextTab.id);
    tabRefs.current[nextTab.id]?.focus();
  }

  async function handleUpdateSubmit(e) {
    e.preventDefault();
    if (isBusy || !isFullReadRole) return;

    const trimmed = message.trim();
    if (trimmed.length < 5) {
      setLocalErrors({ message: "Update message must be at least 5 characters." });
      return;
    }
    if (trimmed.length > 1500) {
      setLocalErrors({ message: "Update message must be 1500 characters or fewer." });
      return;
    }

    setLocalErrors({});
    const res = await onAddUpdate({
      message: trimmed,
      kind,
      visibility: "GUEST_VISIBLE",
    });
    if (res?.ok) {
      setMessage("");
      setKind("NOTE");
      setComposerOpen(false);
      setActiveTab("all");
    }
  }

  const headerContent = (
    <>
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
        <div className="min-w-0 flex-1">
          {embedded ? (
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">
              Activity History
            </h2>
          ) : (
            <CardTitle className="text-[16px]">Activity History</CardTitle>
          )}
          <p className="mt-1 text-[12.5px] text-[var(--text-tertiary)]">
            {isFullReadRole
              ? "Workflow events, escalations, and sent guest emails. Internal conversation stays in Communications."
              : "Historical updates and resolution proposals."}
          </p>
        </div>

        {isFullReadRole && (
          <Button
            type="button"
            variant={composerOpen ? "ghost" : "secondary"}
            size="sm"
            className="shrink-0 self-start"
            aria-expanded={composerOpen}
            aria-controls={composerPanelId}
            disabled={isBusy}
            onClick={() => {
              setLocalErrors({});
              setComposerOpen((prev) => !prev);
            }}
          >
            {composerOpen ? "Cancel" : "Post Guest Update"}
          </Button>
        )}
      </div>

      <div
        role="tablist"
        aria-label="Activity history views"
        onKeyDown={handleTabKeyDown}
        className="mt-3 flex flex-wrap items-center gap-1.5"
      >
        {tabs.map((tab) => {
          const isSelected = effectiveTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              id={`${baseId}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              className={[
                "inline-flex min-h-8 items-center justify-center gap-1 rounded-full border px-3 py-1 text-[12px] font-medium leading-tight transition-colors duration-[var(--duration-fast)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] cursor-pointer",
                isSelected
                  ? "border-[var(--staff-navy)] bg-[var(--staff-navy)] text-white"
                  : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted-surface)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              <span>{tab.label}</span>
              <span
                className={`text-[11px] font-normal tabular-nums ${
                  isSelected ? "text-white/80" : "text-[var(--text-tertiary)]"
                }`}
              >
                ({tab.count})
              </span>
            </button>
          );
        })}
      </div>
    </>
  );

  const bodyContent = (
    <>
      {isFullReadRole && composerOpen && (
        <div
          id={composerPanelId}
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 p-4"
        >
          <form onSubmit={handleUpdateSubmit} noValidate className="space-y-3.5">
            <div className="rounded-lg border border-[var(--staff-external-border)] bg-[var(--staff-external-bg)]/70 px-3 py-2 text-xs font-medium text-[var(--staff-external-text)]">
              Guest-visible tracking update — appears on the guest tracking page (does not send an
              automatic email). Use Messages for internal staff conversation.
            </div>

            <div className="max-w-xs">
              <Select
                id="update-kind"
                label="Update Type"
                value={kind}
                disabled={isBusy}
                onChange={(e) => setKind(e.target.value)}
              >
                {UPDATE_KIND_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>

            <Textarea
              id="update-message"
              label="Guest-Visible Tracking Update"
              required
              rows={3}
              value={message}
              disabled={isBusy}
              hint="5 to 1500 characters."
              error={localErrors.message || noteFieldErrors.message}
              placeholder="Write a progress update or explanation to show on the guest tracking page..."
              onChange={(e) => {
                setMessage(e.target.value);
                setLocalErrors({});
              }}
            />

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={busyAction === "add-update"}
                disabled={isBusy}
              >
                Post Guest-Visible Update
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isBusy}
                onClick={() => {
                  setLocalErrors({});
                  setComposerOpen(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        </div>
      )}

      <div
        role="tabpanel"
        id={`${baseId}-panel-${effectiveTab}`}
        aria-labelledby={`${baseId}-tab-${effectiveTab}`}
      >
        {visibleEvents.length === 0 ? (
          <p className="py-3 text-[13.5px] text-[var(--text-tertiary)]">
            {EMPTY_MESSAGES[effectiveTab] || EMPTY_MESSAGES.all}
          </p>
        ) : (
          <ol
            aria-label={`${tabs.find((t) => t.id === effectiveTab)?.label || "All"} timeline events`}
            className="divide-y divide-[var(--border-hairline)]/60"
          >
            {visibleEvents.map((event, index) => (
              <TimelineEventRow
                key={event.id}
                event={event}
                isLast={index === visibleEvents.length - 1}
              />
            ))}
          </ol>
        )}
      </div>
    </>
  );

  if (embedded) {
    return (
      <section
        aria-label="Activity History"
        className="isolate space-y-4 border-t border-[var(--border-hairline)] pt-6"
      >
        <div className="space-y-1">{headerContent}</div>
        <div className="space-y-4">{bodyContent}</div>
      </section>
    );
  }

  return (
    <Card className="rounded-xl">
      <CardHeader className="border-b border-[var(--border-hairline)] pb-3.5">
        {headerContent}
      </CardHeader>
      <CardContent className="pt-4 space-y-4">{bodyContent}</CardContent>
    </Card>
  );
}
