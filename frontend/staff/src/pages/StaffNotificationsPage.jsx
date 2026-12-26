import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../api/staffComplaints.js";
import {
  fetchStaffNotificationDetail,
  fetchStaffNotificationStats,
  fetchStaffNotifications,
  retryStaffNotification,
} from "../api/staffNotifications.js";
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  Select,
  Skeleton,
  TableSkeleton,
} from "@shared/components/ui/index.js";

export const NOTIFICATION_STATUS_OPTIONS = Object.freeze([
  { value: "PENDING", label: "Pending" },
  { value: "PROCESSING", label: "Processing" },
  { value: "SENT", label: "Sent" },
  { value: "FAILED", label: "Failed" },
]);

export const NOTIFICATION_TYPE_OPTIONS = Object.freeze([
  { value: "GUEST_CONFIRMATION", label: "Guest Confirmation" },
  { value: "GUEST_CUSTOM_MESSAGE", label: "Guest Custom Message" },
  { value: "INTERNAL_COMPLAINT_SUBMITTED_MGMT", label: "Management: New Complaint" },
  { value: "INTERNAL_COMPLAINT_ASSIGNED", label: "Department: Complaint Assigned" },
  { value: "INTERNAL_RESOLUTION_SUBMITTED", label: "Management: Resolution Submitted" },
  { value: "INTERNAL_RESOLUTION_RETURNED", label: "Department: Resolution Returned" },
  { value: "INTERNAL_COMPLAINT_ESCALATED", label: "Escalation / Attention Alert" },
  { value: "INTERNAL_FEEDBACK_RECEIVED", label: "Management: Feedback Received" },
  { value: "ACCOUNT_PASSWORD_RESET", label: "Account Password Reset" },
  { value: "GUEST_TRACKING_RECOVERY", label: "Guest Tracking Recovery" },
  { value: "INTERNAL_NEW_COMPLAINT", label: "Legacy: Internal New Complaint" },
  { value: "GUEST_STATUS_UPDATE", label: "Legacy: Guest Status Update" },
  { value: "GUEST_PROGRESS_UPDATE", label: "Legacy: Guest Progress Update" },
  { value: "GUEST_RESOLVED", label: "Legacy: Guest Resolved" },
  { value: "GUEST_CLOSED", label: "Legacy: Guest Closed" },
]);

const STATUS_PILL_OPTIONS = Object.freeze([
  { value: "", label: "All" },
  ...NOTIFICATION_STATUS_OPTIONS,
]);

const TYPE_LABELS = Object.freeze(
  Object.fromEntries(NOTIFICATION_TYPE_OPTIONS.map((t) => [t.value, t.label]))
);

const STATUS_BADGES = Object.freeze({
  PENDING: { label: "Pending", tone: "warning" },
  PROCESSING: { label: "Processing", tone: "info" },
  SENT: { label: "Sent", tone: "success" },
  FAILED: { label: "Failed", tone: "error" },
});

const PAGE_SIZE_OPTIONS = Object.freeze([10, 20, 50]);
const DEFAULT_PAGE_SIZE = 20;
const ANONYMISED_RECIPIENT_PLACEHOLDERS = Object.freeze(
  new Set(["[anonymised]", "anonymised@redacted.invalid"])
);
const RECIPIENT_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatTypeLabel(type) {
  return TYPE_LABELS[type] || type || "Notification";
}

function isAnonymisedRecipientValue(recipient) {
  if (typeof recipient !== "string") return false;
  return ANONYMISED_RECIPIENT_PLACEHOLDERS.has(recipient.trim().toLowerCase());
}

function formatRecipient(recipient) {
  if (!recipient) return "—";
  if (isAnonymisedRecipientValue(recipient)) return "Anonymised Guest";
  return recipient;
}

function formatDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function NotificationStatusBadge({ status }) {
  const meta = STATUS_BADGES[status] || { label: status || "Unknown", tone: "neutral" };
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

function RefreshIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      className="h-3.5 w-3.5 shrink-0"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15.8 8.2A6 6 0 1 0 16 12m-.2-3.8V4.5m0 3.7h-3.5"
      />
    </svg>
  );
}

function SlidersIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      className="h-3.5 w-3.5 shrink-0"
    >
      <path strokeLinecap="round" d="M4 6h12M6.5 10h7M8.5 14h3" />
    </svg>
  );
}

function ChevronRightIcon({ className = "h-3.5 w-3.5 shrink-0" }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className={className}>
      <path
        fillRule="evenodd"
        d="M7.22 4.22a.75.75 0 0 1 1.06 0l5.25 5.25a.75.75 0 0 1 0 1.06l-5.25 5.25a.75.75 0 1 1-1.06-1.06L11.94 10 7.22 5.28a.75.75 0 0 1 0-1.06Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function KpiSegment({ label, value, caption, active, emphasizeError = false, className = "", onClick }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={[
        "relative flex min-w-0 flex-col items-start justify-between px-4 py-3.5 text-left cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--border-focus)]",
        active
          ? "bg-[var(--bg-row-selected)]"
          : "bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {active && (
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[2px] bg-[var(--staff-navy)]"
        />
      )}
      <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
        {label}
      </span>
      <span
        className={[
          "mt-1.5 text-[24px] font-semibold leading-none tracking-[-0.02em] tabular-nums",
          emphasizeError ? "text-[var(--semantic-error-text)]" : "text-[var(--text-primary)]",
        ].join(" ")}
      >
        {value}
      </span>
      {caption ? (
        <span className="mt-1.5 text-[11px] leading-snug text-[var(--text-secondary)] tabular-nums">
          {caption}
        </span>
      ) : null}
    </button>
  );
}

export function StaffNotificationsPage({
  token,
  user,
  selectedNotificationId = "",
  onSelectNotification,
  onBackToDirectory,
  onOpenComplaint,
  onOpenFeedback,
  onLogout,
}) {
  const isManagement = user?.role === "MANAGEMENT";

  // Stats state
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState("");

  // List state
  const [notifications, setNotifications] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [recipientInput, setRecipientInput] = useState("");
  const [recipientError, setRecipientError] = useState("");
  const [appliedRecipient, setAppliedRecipient] = useState("");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState("");

  // Detail state
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailStatus, setDetailStatus] = useState(null);

  // Manual retry state
  const [retryConfirmOpen, setRetryConfirmOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");
  const [retrySuccess, setRetrySuccess] = useState("");

  const mountedRef = useRef(true);
  const statsReqIdRef = useRef(0);
  const listReqIdRef = useRef(0);
  const detailReqIdRef = useRef(0);
  const currentIdRef = useRef(selectedNotificationId);
  currentIdRef.current = selectedNotificationId;
  const retryGenRef = useRef(0);
  const retryBusyRef = useRef(false);

  // Track mount lifecycle safely under React StrictMode and invalidate in-flight requests on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      statsReqIdRef.current += 1;
      listReqIdRef.current += 1;
      detailReqIdRef.current += 1;
      retryGenRef.current += 1;
      retryBusyRef.current = false;
    };
  }, []);

  const loadStats = useCallback(async () => {
    if (!isManagement) return;
    const reqId = statsReqIdRef.current + 1;
    statsReqIdRef.current = reqId;
    setStatsLoading(true);
    setStatsError("");

    try {
      const data = await fetchStaffNotificationStats(token);
      if (!mountedRef.current || statsReqIdRef.current !== reqId) return;
      setStats(data);
    } catch (err) {
      if (!mountedRef.current || statsReqIdRef.current !== reqId) return;
      if (err instanceof ApiError && err.status === 401) {
        onLogout?.("Your session has expired. Please sign in again.");
        return;
      }
      setStatsError(err?.message || "Failed to load notification statistics.");
    } finally {
      if (mountedRef.current && statsReqIdRef.current === reqId) {
        setStatsLoading(false);
      }
    }
  }, [isManagement, token, onLogout]);

  const loadDirectory = useCallback(async () => {
    if (!isManagement) return;
    const reqId = listReqIdRef.current + 1;
    listReqIdRef.current = reqId;
    setListLoading(true);
    setListError("");

    try {
      const { items, pagination: nextPagination } = await fetchStaffNotifications(token, {
        status: statusFilter || undefined,
        type: typeFilter || undefined,
        recipient: appliedRecipient || undefined,
        createdFrom: createdFrom || undefined,
        createdTo: createdTo || undefined,
        page,
        pageSize,
      });
      if (!mountedRef.current || listReqIdRef.current !== reqId) return;
      setNotifications(items);
      setPagination(nextPagination);
    } catch (err) {
      if (!mountedRef.current || listReqIdRef.current !== reqId) return;
      if (err instanceof ApiError && err.status === 401) {
        onLogout?.("Your session has expired. Please sign in again.");
        return;
      }
      setListError(err?.message || "Failed to load notifications.");
    } finally {
      if (mountedRef.current && listReqIdRef.current === reqId) {
        setListLoading(false);
      }
    }
  }, [
    isManagement,
    token,
    statusFilter,
    typeFilter,
    appliedRecipient,
    createdFrom,
    createdTo,
    page,
    pageSize,
    onLogout,
  ]);

  const loadDetail = useCallback(async () => {
    if (!isManagement || !selectedNotificationId) return;
    const targetId = selectedNotificationId;
    const reqId = detailReqIdRef.current + 1;
    detailReqIdRef.current = reqId;

    const isCurrentDetail = () =>
      mountedRef.current &&
      currentIdRef.current === targetId &&
      detailReqIdRef.current === reqId;

    setDetailLoading(true);
    setDetailError("");
    setDetailStatus(null);

    try {
      const data = await fetchStaffNotificationDetail(token, targetId);
      if (!isCurrentDetail()) return;
      setDetail(data);
    } catch (err) {
      if (!isCurrentDetail()) return;
      if (err instanceof ApiError && err.status === 401) {
        onLogout?.("Your session has expired. Please sign in again.");
        return;
      }
      setDetail(null);
      setDetailStatus(err instanceof ApiError ? err.status : null);
      setDetailError(err?.message || "Failed to load notification details.");
    } finally {
      if (isCurrentDetail()) {
        setDetailLoading(false);
      }
    }
  }, [isManagement, token, selectedNotificationId, onLogout]);

  useEffect(() => {
    if (!isManagement) return;

    // Invalidate any stale in-flight retry when switching notification IDs or views
    retryGenRef.current += 1;
    retryBusyRef.current = false;
    setRetrying(false);
    setRetryConfirmOpen(false);
    setRetryError("");
    setRetrySuccess("");

    if (selectedNotificationId) {
      setDetail((prev) => (prev && prev.id === selectedNotificationId ? prev : null));
      loadDetail();
    } else {
      detailReqIdRef.current += 1;
      setDetail(null);
      setDetailError("");
      setDetailStatus(null);
      loadStats();
      loadDirectory();
    }
  }, [isManagement, selectedNotificationId, loadStats, loadDirectory, loadDetail]);

  if (!isManagement) {
    return (
      <section aria-label="Notification Operations Access Restricted" className="space-y-4">
        <Alert tone="error" title="Management access required">
          Only Management accounts can view or manage notification delivery operations.
        </Alert>
      </section>
    );
  }

  async function handleConfirmRetry() {
    if (retryBusyRef.current || !selectedNotificationId) return;

    const targetId = selectedNotificationId;
    const myGen = retryGenRef.current + 1;
    retryGenRef.current = myGen;
    const isCurrent = () =>
      mountedRef.current && currentIdRef.current === targetId && retryGenRef.current === myGen;

    retryBusyRef.current = true;
    setRetrying(true);
    setRetryError("");
    setRetrySuccess("");

    try {
      const updated = await retryStaffNotification(token, targetId);
      if (!isCurrent()) return;
      setDetail(updated);
      setRetryConfirmOpen(false);
      setRetrySuccess(
        "Manual retry scheduled. The notification has been queued for immediate delivery."
      );
    } catch (err) {
      if (!isCurrent()) return;
      setRetryConfirmOpen(false);
      if (err instanceof ApiError) {
        if (err.status === 401) {
          onLogout?.("Your session has expired. Please sign in again.");
          return;
        }
        setRetryError(err.message || "Could not schedule manual retry.");
        if (err.status === 409) {
          // Re-sync authoritative state after conflict rejection
          loadDetail();
        }
      } else {
        setRetryError("We could not reach the server. Please try again.");
      }
    } finally {
      if (isCurrent()) {
        retryBusyRef.current = false;
        setRetrying(false);
      }
    }
  }

  // ─── NOTIFICATION DETAIL VIEW (/notifications/:id) ────────────────────────
  if (selectedNotificationId) {
    const isMismatchedDetail = Boolean(detail && detail.id !== selectedNotificationId);

    if (detailLoading || isMismatchedDetail) {
      return (
        <div aria-busy="true" aria-label="Loading notification details" className="space-y-5">
          <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-[var(--shadow-xs)] space-y-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-7 w-1/2" />
            <Skeleton className="h-4 w-1/3" />
          </div>
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
            <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-[var(--shadow-xs)] space-y-3">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-24 w-full" />
            </div>
            <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-[var(--shadow-xs)] space-y-3">
              <Skeleton className="h-5 w-36" />
              <Skeleton className="h-20 w-full" />
            </div>
          </div>
        </div>
      );
    }

    if (!detail) {
      return (
        <div className="space-y-4">
          <Button variant="ghost" size="sm" onClick={onBackToDirectory} className="-ml-2">
            &larr; Back to Notifications
          </Button>
          <Alert
            tone="error"
            title={
              detailStatus === 404
                ? "Notification Not Found"
                : detailStatus === 400
                  ? "Invalid Notification ID"
                  : "Unable to Load Notification"
            }
            action={
              detailStatus !== 404 && detailStatus !== 400 ? (
                <Button variant="secondary" size="sm" onClick={loadDetail}>
                  Retry
                </Button>
              ) : undefined
            }
          >
            {detailError || "Notification not found."}
          </Alert>
        </div>
      );
    }

    const isAnonymisedRecipient = isAnonymisedRecipientValue(detail.recipient);
    const ccRecipients =
      !isAnonymisedRecipient && Array.isArray(detail.ccRecipients) ? detail.ccRecipients : [];

    const retryUnavailableReason =
      detail.status === "SENT"
        ? "Delivered notifications cannot be retried."
        : detail.status === "PROCESSING"
          ? "This notification is currently being processed by the delivery worker."
          : detail.status === "PENDING"
            ? "This notification is already queued for delivery."
            : "This failed notification cannot be manually retried because its context, recipient snapshot, or anonymisation state must be resolved first.";

    return (
      <section aria-labelledby="notification-detail-heading" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={onBackToDirectory} className="-ml-2">
            &larr; Back to Notifications
          </Button>
          <Button variant="secondary" size="sm" onClick={loadDetail} disabled={retrying}>
            <RefreshIcon />
            <span>Refresh Notification</span>
          </Button>
        </div>

        {retrySuccess && (
          <Alert
            tone="success"
            action={
              <Button variant="ghost" size="sm" onClick={() => setRetrySuccess("")}>
                Dismiss
              </Button>
            }
          >
            {retrySuccess}
          </Alert>
        )}

        {retryError && (
          <Alert tone="error" title="Manual retry could not be scheduled">
            {retryError}
          </Alert>
        )}

        {/* Header */}
        <header className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-5 py-5 shadow-[var(--shadow-xs)] sm:px-6">
          <div className="min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <NotificationStatusBadge status={detail.status} />
              {detail.isScheduledForRetry && (
                <Badge tone="amber" dot={false}>
                  Scheduled Retry
                </Badge>
              )}
              {detail.status === "FAILED" && (
                <Badge tone={detail.canManualRetry ? "amber" : "neutral"} dot={false}>
                  {detail.canManualRetry ? "Retryable" : "Not Retryable"}
                </Badge>
              )}
            </div>
            <h1
              id="notification-detail-heading"
              className="text-[22px] font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-[26px] break-words"
            >
              {formatTypeLabel(detail.type)}
            </h1>
            <p className="inline-flex max-w-full items-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-xs text-[var(--text-secondary)] break-all">
              {detail.id}
            </p>
          </div>
        </header>

        {/* Two-column desktop layout / stacked below xl */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
          {/* Delivery Record */}
          <div className="min-w-0 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-xs)]">
            <div className="border-b border-[var(--border-hairline)] px-5 py-4 sm:px-6">
              <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                Delivery Record
              </h2>
              <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                Recipient projection, attempt timestamps, linked record reference, and sanitised
                provider status.
              </p>
            </div>

            <div className="space-y-5 px-5 py-5 sm:px-6">
              <dl className="grid grid-cols-1 gap-x-6 gap-y-4 text-[14px] sm:grid-cols-2">
                <div className="min-w-0">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                    Recipient
                  </dt>
                  <dd className="mt-1 font-medium text-[var(--text-primary)] break-words">
                    {formatRecipient(detail.recipient)}
                  </dd>
                </div>

                <div className="min-w-0">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                    CC Recipients
                  </dt>
                  <dd className="mt-1 font-medium text-[var(--text-primary)] break-words">
                    {isAnonymisedRecipient
                      ? "Suppressed for anonymised guest"
                      : ccRecipients.length > 0
                        ? ccRecipients.join(", ")
                        : "None"}
                  </dd>
                </div>

                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                    Delivery Attempts
                  </dt>
                  <dd className="mt-1 font-medium text-[var(--text-primary)] tabular-nums">
                    {detail.attempts ?? 0} total ({detail.manualRetryCount ?? 0} manual{" "}
                    {detail.manualRetryCount === 1 ? "retry" : "retries"})
                  </dd>
                </div>

                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                    Created
                  </dt>
                  <dd className="mt-1 font-medium text-[var(--text-primary)] tabular-nums">
                    {formatDateTime(detail.createdAt)}
                  </dd>
                </div>

                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                    Sent At
                  </dt>
                  <dd className="mt-1 font-medium text-[var(--text-primary)] tabular-nums">
                    {formatDateTime(detail.sentAt)}
                  </dd>
                </div>

                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                    Next Attempt
                  </dt>
                  <dd className="mt-1 font-medium text-[var(--text-primary)] tabular-nums">
                    {detail.nextAttemptAt ? formatDateTime(detail.nextAttemptAt) : "—"}
                  </dd>
                </div>

                {detail.lastAttemptAt && (
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                      Last Attempt
                    </dt>
                    <dd className="mt-1 font-medium text-[var(--text-secondary)] tabular-nums">
                      {formatDateTime(detail.lastAttemptAt)}
                    </dd>
                  </div>
                )}

                {detail.providerMessageId && (
                  <div className="min-w-0">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                      Provider Message ID
                    </dt>
                    <dd className="mt-1 font-mono text-xs text-[var(--text-primary)] break-all">
                      {detail.providerMessageId}
                    </dd>
                  </div>
                )}

                {detail.complaintReference && (
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                      Linked Complaint
                    </dt>
                    <dd className="mt-1">
                      {onOpenComplaint && detail.complaintId ? (
                        <button
                          type="button"
                          onClick={() => onOpenComplaint(detail.complaintId)}
                          className="rounded-md font-mono text-xs font-semibold text-[var(--staff-navy)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] focus-visible:ring-offset-2 cursor-pointer"
                        >
                          {detail.complaintReference}
                        </button>
                      ) : (
                        <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                          {detail.complaintReference}
                        </span>
                      )}
                    </dd>
                  </div>
                )}

                {detail.feedbackReference && (
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                      Linked Feedback
                    </dt>
                    <dd className="mt-1">
                      {onOpenFeedback && detail.feedbackId ? (
                        <button
                          type="button"
                          onClick={() => onOpenFeedback(detail.feedbackId)}
                          className="rounded-md font-mono text-xs font-semibold text-[var(--staff-navy)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] focus-visible:ring-offset-2 cursor-pointer"
                        >
                          {detail.feedbackReference}
                        </button>
                      ) : (
                        <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                          {detail.feedbackReference}
                        </span>
                      )}
                    </dd>
                  </div>
                )}
              </dl>

              {(detail.errorCode || detail.errorSummary) && (
                <Alert tone="error" title="Sanitised Delivery Error Details">
                  {detail.errorCode && (
                    <p className="font-mono text-xs font-semibold">{detail.errorCode}</p>
                  )}
                  {detail.errorSummary && <p className="mt-1">{detail.errorSummary}</p>}
                </Alert>
              )}
            </div>
          </div>

          {/* Manual Delivery Retry */}
          <aside
            aria-label="Manual Delivery Retry"
            className="min-w-0 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-xs)]"
          >
            <div className="border-b border-[var(--border-hairline)] px-5 py-4">
              <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                Manual Delivery Retry
              </h2>
              <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                Re-queue eligible failed notifications for immediate delivery. The server
                revalidates eligibility transactionally before scheduling a retry.
              </p>
            </div>
            <div className="px-5 py-5">
              {detail.canManualRetry ? (
                <Button
                  variant="primary"
                  loading={retrying}
                  disabled={retrying}
                  onClick={() => setRetryConfirmOpen(true)}
                  className="w-full sm:w-auto"
                >
                  Retry Notification
                </Button>
              ) : (
                <Alert tone="info" title="Manual retry unavailable">
                  {retryUnavailableReason}
                </Alert>
              )}
            </div>
          </aside>
        </div>

        <ConfirmDialog
          open={retryConfirmOpen}
          onClose={() => setRetryConfirmOpen(false)}
          onConfirm={handleConfirmRetry}
          title="Schedule manual notification retry?"
          description="This re-queues the failed notification for immediate delivery with a new provider idempotency key while preserving cumulative attempt history."
          confirmLabel="Confirm Retry"
          confirmVariant="primary"
          loading={retrying}
        />
      </section>
    );
  }

  // ─── DIRECTORY VIEW (/notifications) ──────────────────────────────────────
  const secondaryFilterCount = [
    typeFilter,
    createdFrom,
    createdTo,
    pageSize !== DEFAULT_PAGE_SIZE ? String(pageSize) : "",
  ].filter(Boolean).length;

  const hasActiveFilters = Boolean(
    statusFilter ||
      typeFilter ||
      appliedRecipient ||
      createdFrom ||
      createdTo ||
      pageSize !== DEFAULT_PAGE_SIZE
  );
  const selectedStatusLabel =
    NOTIFICATION_STATUS_OPTIONS.find((opt) => opt.value === statusFilter)?.label || statusFilter;
  const selectedTypeLabel = typeFilter ? formatTypeLabel(typeFilter) : "";

  function handleSelectStatusFilter(nextStatus) {
    setStatusFilter(nextStatus);
    setPage(1);
  }

  function handleKpiClick(targetStatus) {
    if (targetStatus === "") {
      setStatusFilter("");
    } else {
      setStatusFilter((prev) => (prev === targetStatus ? "" : targetStatus));
    }
    setPage(1);
  }

  function handleApplyRecipient(event) {
    event.preventDefault();
    const trimmed = recipientInput.trim().toLowerCase();

    if (!trimmed) {
      setRecipientError("");
      setAppliedRecipient("");
      setPage(1);
      return;
    }

    if (trimmed.length > 254 || !RECIPIENT_EMAIL_REGEX.test(trimmed)) {
      setRecipientError("Enter a valid exact email address (e.g. guest@example.com).");
      return;
    }

    setRecipientError("");
    setAppliedRecipient(trimmed);
    setPage(1);
  }

  function handleClearFilters() {
    setStatusFilter("");
    setTypeFilter("");
    setRecipientInput("");
    setRecipientError("");
    setAppliedRecipient("");
    setCreatedFrom("");
    setCreatedTo("");
    setPageSize(DEFAULT_PAGE_SIZE);
    setPage(1);
  }

  function handleRefreshAll() {
    loadStats();
    loadDirectory();
  }

  return (
    <section aria-labelledby="notifications-ops-heading" className="space-y-5">
      {/* Header (no legacy decorative eyebrow) */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1
            id="notifications-ops-heading"
            className="text-[22px] font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-[26px]"
          >
            Notification Operations
          </h1>
          <p className="mt-0.5 text-[13.5px] text-[var(--text-secondary)]">
            Transactional email outbox for delivery monitoring, sanitised error inspection, and
            eligible manual retries.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!listLoading && !listError && (
            <span className="inline-flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] tabular-nums">
              {pagination.total} {pagination.total === 1 ? "notification" : "notifications"}
            </span>
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={listLoading || statsLoading}
            onClick={handleRefreshAll}
          >
            <RefreshIcon />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Segmented Delivery KPI Strip */}
      {statsError ? (
        <Alert
          tone="error"
          title="Unable to load delivery statistics"
          action={
            <Button variant="secondary" size="sm" onClick={loadStats}>
              Retry
            </Button>
          }
        >
          {statsError}
        </Alert>
      ) : statsLoading && !stats ? (
        <div
          aria-hidden="true"
          className="grid grid-cols-2 gap-px overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--border-hairline)] shadow-[var(--shadow-xs)] sm:grid-cols-3 lg:grid-cols-5"
        >
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className={`bg-[var(--bg-elevated)] px-4 py-3.5 ${i === 4 ? "col-span-2 sm:col-span-1" : ""}`}
            >
              <Skeleton className="h-3 w-16" />
              <Skeleton className="mt-2.5 h-6 w-12" />
            </div>
          ))}
        </div>
      ) : stats ? (
        <section
          aria-label="Notification delivery statistics"
          className="grid grid-cols-2 gap-px overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--border-hairline)] shadow-[var(--shadow-xs)] sm:grid-cols-3 lg:grid-cols-5"
        >
          <KpiSegment
            label="Total"
            value={stats.total}
            active={statusFilter === ""}
            onClick={() => handleKpiClick("")}
          />
          <KpiSegment
            label="Sent"
            value={stats.sent}
            active={statusFilter === "SENT"}
            onClick={() => handleKpiClick("SENT")}
          />
          <KpiSegment
            label="Pending"
            value={stats.pending}
            caption={`${stats.pendingScheduledRetry} scheduled retry`}
            active={statusFilter === "PENDING"}
            onClick={() => handleKpiClick("PENDING")}
          />
          <KpiSegment
            label="Processing"
            value={stats.processing}
            active={statusFilter === "PROCESSING"}
            onClick={() => handleKpiClick("PROCESSING")}
          />
          <KpiSegment
            label="Failed"
            value={stats.failed}
            caption={`${stats.failedRetryable} retryable · ${stats.failedInvalidContext} blocked`}
            active={statusFilter === "FAILED"}
            emphasizeError={stats.failed > 0}
            className="col-span-2 sm:col-span-1"
            onClick={() => handleKpiClick("FAILED")}
          />
        </section>
      ) : null}

      {/* Status Filter Pills */}
      <div
        role="group"
        aria-label="Filter by status"
        className="flex flex-wrap items-center gap-1.5"
      >
        {STATUS_PILL_OPTIONS.map((pill) => {
          const isActive = statusFilter === pill.value;
          return (
            <button
              key={pill.value || "ALL"}
              type="button"
              aria-pressed={isActive}
              onClick={() => handleSelectStatusFilter(pill.value)}
              className={[
                "inline-flex items-center whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
                isActive
                  ? "border-[var(--staff-navy)] bg-[var(--staff-navy)] text-white"
                  : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {/* Compact Filter Bar & Collapsible Secondary Filters */}
      <div
        role="region"
        aria-label="Filter notifications"
        className="space-y-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 shadow-[var(--shadow-xs)]"
      >
        <form onSubmit={handleApplyRecipient} noValidate className="space-y-3">
          <div className="flex flex-wrap items-start gap-2">
            <div className="min-w-[200px] flex-1 space-y-1">
              <Input
                id="notif-recipient-filter"
                type="text"
                inputMode="email"
                autoComplete="off"
                aria-label="Recipient Email (Exact Match)"
                aria-invalid={Boolean(recipientError) || undefined}
                aria-describedby={recipientError ? "notif-recipient-error" : undefined}
                value={recipientInput}
                placeholder="Exact recipient email (e.g. guest@example.com)"
                onChange={(e) => {
                  setRecipientInput(e.target.value);
                  if (recipientError) setRecipientError("");
                }}
              />
              {recipientError && (
                <p
                  id="notif-recipient-error"
                  role="alert"
                  className="text-xs font-medium text-[var(--semantic-error-text)]"
                >
                  {recipientError}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" variant="primary" size="md">
                Apply
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="md"
                aria-expanded={filtersOpen}
                aria-controls="notif-secondary-filters"
                onClick={() => setFiltersOpen((open) => !open)}
              >
                <SlidersIcon />
                <span>Filters</span>
                {secondaryFilterCount > 0 && (
                  <span className="ml-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--staff-navy)] px-1 text-[10px] font-semibold text-white tabular-nums">
                    {secondaryFilterCount}
                  </span>
                )}
              </Button>
              {(hasActiveFilters || recipientInput || recipientError) && (
                <Button type="button" variant="ghost" size="md" onClick={handleClearFilters}>
                  Clear Filters
                </Button>
              )}
            </div>
          </div>

          {filtersOpen && (
            <div
              id="notif-secondary-filters"
              className="grid grid-cols-1 gap-3 border-t border-[var(--border-hairline)] pt-3 sm:grid-cols-2 lg:grid-cols-4"
            >
              <Select
                id="notif-type-filter"
                label="Notification Type"
                aria-label="Filter by notification type"
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Types</option>
                {NOTIFICATION_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>

              <Input
                id="notif-created-from"
                type="date"
                label="From Date"
                value={createdFrom}
                onChange={(e) => {
                  setCreatedFrom(e.target.value);
                  setPage(1);
                }}
              />

              <Input
                id="notif-created-to"
                type="date"
                label="To Date"
                value={createdTo}
                onChange={(e) => {
                  setCreatedTo(e.target.value);
                  setPage(1);
                }}
              />

              <Select
                id="notif-page-size"
                label="Rows per page"
                aria-label="Notifications per page"
                value={String(pageSize)}
                onChange={(e) => {
                  const parsed = Number(e.target.value);
                  if (!PAGE_SIZE_OPTIONS.includes(parsed)) return;
                  setPageSize(parsed);
                  setPage(1);
                }}
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={String(size)}>
                    {size} per page
                  </option>
                ))}
              </Select>
            </div>
          )}

          {hasActiveFilters && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-hairline)] pt-2.5 text-xs text-[var(--text-secondary)]">
              <span className="font-medium text-[var(--text-tertiary)]">Active filters:</span>
              {statusFilter && (
                <span className="inline-flex items-center rounded-md border border-[var(--staff-navy-border)] bg-[var(--staff-navy-tint)] px-2 py-0.5 font-medium text-[var(--staff-navy)]">
                  Status: {selectedStatusLabel}
                </span>
              )}
              {typeFilter && (
                <span className="inline-flex items-center rounded-md border border-[var(--staff-navy-border)] bg-[var(--staff-navy-tint)] px-2 py-0.5 font-medium text-[var(--staff-navy)]">
                  Type: {selectedTypeLabel}
                </span>
              )}
              {appliedRecipient && (
                <span className="inline-flex items-center rounded-md border border-[var(--staff-navy-border)] bg-[var(--staff-navy-tint)] px-2 py-0.5 font-mono font-medium text-[var(--staff-navy)] break-all">
                  Recipient: {appliedRecipient}
                </span>
              )}
              {(createdFrom || createdTo) && (
                <span className="inline-flex items-center rounded-md border border-[var(--staff-navy-border)] bg-[var(--staff-navy-tint)] px-2 py-0.5 font-medium text-[var(--staff-navy)] tabular-nums">
                  Dates: {createdFrom || "Any"} &rarr; {createdTo || "Any"}
                </span>
              )}
              {pageSize !== DEFAULT_PAGE_SIZE && (
                <span className="inline-flex items-center rounded-md border border-[var(--staff-navy-border)] bg-[var(--staff-navy-tint)] px-2 py-0.5 font-medium text-[var(--staff-navy)] tabular-nums">
                  Rows: {pageSize}
                </span>
              )}
            </div>
          )}
        </form>
      </div>

      {listError && (
        <Alert
          tone="error"
          title="Unable to load notifications"
          action={
            <Button variant="secondary" size="sm" disabled={listLoading} onClick={loadDirectory}>
              Retry
            </Button>
          }
        >
          {listError}
        </Alert>
      )}

      {listLoading ? (
        <TableSkeleton rows={5} columns={5} />
      ) : notifications.length === 0 ? (
        <EmptyState
          title="No notifications found"
          description={
            hasActiveFilters
              ? "No notifications match the selected filters."
              : "Transactional email notifications will appear here once queued."
          }
          action={
            hasActiveFilters ? (
              <Button variant="secondary" size="sm" onClick={handleClearFilters}>
                Clear Filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {/* Desktop table (lg+) */}
          <div className="hidden lg:block overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-xs)]">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">Notifications directory</caption>
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                  <th scope="col" className="px-5 py-3">
                    Type &amp; Reference
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Recipient
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Attempts
                  </th>
                  <th scope="col" className="px-5 py-3 text-right">
                    Created
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-[14px]">
                {notifications.map((n) => (
                  <tr
                    key={n.id}
                    className="group transition-colors duration-150 hover:bg-[var(--bg-subtle)]/70"
                  >
                    <td className="px-5 py-3.5 align-top">
                      <button
                        type="button"
                        onClick={() => onSelectNotification?.(n.id)}
                        className="block w-full rounded-md text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] focus-visible:ring-offset-2"
                      >
                        <p className="font-medium text-[var(--text-primary)] group-hover:text-[var(--staff-navy)] transition-colors">
                          {formatTypeLabel(n.type)}
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-[var(--text-tertiary)]">
                          {n.complaintReference || n.feedbackReference || n.id.slice(0, 8)}
                        </p>
                      </button>
                    </td>
                    <td className="px-4 py-3.5 align-top text-[13px] text-[var(--text-secondary)] break-words max-w-[260px]">
                      <span>{formatRecipient(n.recipient)}</span>
                      {n.ccCount > 0 && !isAnonymisedRecipientValue(n.recipient) && (
                        <span className="ml-1.5 text-xs text-[var(--text-tertiary)]">
                          (+{n.ccCount} CC)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <NotificationStatusBadge status={n.status} />
                        {n.canManualRetry && (
                          <Badge tone="amber" dot={false}>
                            Retryable
                          </Badge>
                        )}
                        {n.status === "FAILED" && !n.canManualRetry && (
                          <Badge tone="neutral" dot={false}>
                            Not Retryable
                          </Badge>
                        )}
                      </div>
                      {n.errorCode && (
                        <p className="mt-1 font-mono text-[11px] text-[var(--semantic-error-text)]">
                          {n.errorCode}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs text-[var(--text-secondary)] tabular-nums">
                      {n.attempts ?? 0}
                      {n.manualRetryCount > 0 && (
                        <span className="block text-[11px] text-[var(--text-tertiary)]">
                          {n.manualRetryCount} manual
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 align-top text-right whitespace-nowrap text-xs text-[var(--text-secondary)] tabular-nums">
                      <span className="inline-flex items-center justify-end gap-1.5">
                        <span>{formatDateTime(n.createdAt)}</span>
                        <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)] opacity-50 transition-all group-hover:translate-x-0.5 group-hover:text-[var(--staff-navy)] group-hover:opacity-100" />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Tablet & Mobile cards (<lg) */}
          <div className="space-y-3 lg:hidden">
            {notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => onSelectNotification?.(n.id)}
                className="block w-full rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 text-left shadow-[var(--shadow-xs)] transition-colors hover:bg-[var(--bg-subtle)]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] focus-visible:ring-offset-2 cursor-pointer"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--text-primary)] break-words">
                      {formatTypeLabel(n.type)}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-[var(--text-tertiary)]">
                      {n.complaintReference || n.feedbackReference || n.id.slice(0, 8)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <NotificationStatusBadge status={n.status} />
                    {n.canManualRetry && (
                      <Badge tone="amber" dot={false}>
                        Retryable
                      </Badge>
                    )}
                    {n.status === "FAILED" && !n.canManualRetry && (
                      <Badge tone="neutral" dot={false}>
                        Not Retryable
                      </Badge>
                    )}
                  </div>
                </div>
                <p className="mt-2 text-xs text-[var(--text-secondary)] break-words">
                  <span>{formatRecipient(n.recipient)}</span>
                  {n.ccCount > 0 && !isAnonymisedRecipientValue(n.recipient) && (
                    <span className="ml-1 text-[var(--text-tertiary)]">(+{n.ccCount} CC)</span>
                  )}
                </p>
                {n.errorCode && (
                  <p className="mt-1 font-mono text-[11px] text-[var(--semantic-error-text)]">
                    {n.errorCode}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2.5 text-xs text-[var(--text-tertiary)]">
                  <span className="tabular-nums">
                    Attempts: {n.attempts ?? 0}
                    {n.manualRetryCount > 0 ? ` (${n.manualRetryCount} manual)` : ""}
                  </span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <span>{formatDateTime(n.createdAt)}</span>
                    <ChevronRightIcon />
                  </span>
                </div>
              </button>
            ))}
          </div>

          {/* Server-driven pagination */}
          <nav
            aria-label="Notifications pagination"
            className="flex flex-col gap-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3 shadow-[var(--shadow-xs)] sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={listLoading || pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={listLoading || pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </nav>
        </div>
      )}
    </section>
  );
}

