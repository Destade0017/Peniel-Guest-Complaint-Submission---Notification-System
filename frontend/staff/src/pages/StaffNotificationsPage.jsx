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
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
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
const ANONYMISED_EMAIL_PLACEHOLDER = "anonymised@redacted.invalid";

function formatTypeLabel(type) {
  return TYPE_LABELS[type] || type || "Notification";
}

function formatRecipient(recipient) {
  if (!recipient) return "—";
  if (recipient === ANONYMISED_EMAIL_PLACEHOLDER) return "Anonymised Guest";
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
    pageSize: 20,
    total: 0,
    totalPages: 1,
  });
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [recipientInput, setRecipientInput] = useState("");
  const [appliedRecipient, setAppliedRecipient] = useState("");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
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

  const statsReqIdRef = useRef(0);
  const listReqIdRef = useRef(0);
  const listLoadingRef = useRef(false);
  const detailReqIdRef = useRef(0);
  const currentIdRef = useRef(selectedNotificationId);
  currentIdRef.current = selectedNotificationId;
  const retryGenRef = useRef(0);
  const retryBusyRef = useRef(false);

  const loadStats = useCallback(async () => {
    if (!isManagement) return;
    const reqId = statsReqIdRef.current + 1;
    statsReqIdRef.current = reqId;
    setStatsLoading(true);
    setStatsError("");

    try {
      const data = await fetchStaffNotificationStats(token);
      if (statsReqIdRef.current !== reqId) return;
      setStats(data);
    } catch (err) {
      if (statsReqIdRef.current !== reqId) return;
      if (err instanceof ApiError && err.status === 401) {
        onLogout?.("Your session has expired. Please sign in again.");
        return;
      }
      setStatsError(err?.message || "Failed to load notification statistics.");
    } finally {
      if (statsReqIdRef.current === reqId) {
        setStatsLoading(false);
      }
    }
  }, [isManagement, token, onLogout]);

  const loadDirectory = useCallback(async () => {
    if (!isManagement) return;
    const reqId = listReqIdRef.current + 1;
    listReqIdRef.current = reqId;
    listLoadingRef.current = true;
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
      if (listReqIdRef.current !== reqId) return;
      setNotifications(items);
      setPagination(nextPagination);
    } catch (err) {
      if (listReqIdRef.current !== reqId) return;
      if (err instanceof ApiError && err.status === 401) {
        onLogout?.("Your session has expired. Please sign in again.");
        return;
      }
      setListError(err?.message || "Failed to load notifications.");
    } finally {
      if (listReqIdRef.current === reqId) {
        listLoadingRef.current = false;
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
    const reqId = detailReqIdRef.current + 1;
    detailReqIdRef.current = reqId;
    setDetailLoading(true);
    setDetailError("");
    setDetailStatus(null);

    try {
      const data = await fetchStaffNotificationDetail(token, selectedNotificationId);
      if (detailReqIdRef.current !== reqId) return;
      setDetail(data);
    } catch (err) {
      if (detailReqIdRef.current !== reqId) return;
      if (err instanceof ApiError && err.status === 401) {
        onLogout?.("Your session has expired. Please sign in again.");
        return;
      }
      setDetail(null);
      setDetailStatus(err instanceof ApiError ? err.status : null);
      setDetailError(err?.message || "Failed to load notification details.");
    } finally {
      if (detailReqIdRef.current === reqId) {
        setDetailLoading(false);
      }
    }
  }, [isManagement, token, selectedNotificationId, onLogout]);

  useEffect(() => {
    if (!isManagement) return;
    // Invalidate any stale in-flight retry when switching notification IDs
    retryGenRef.current += 1;
    retryBusyRef.current = false;
    setRetrying(false);
    setRetryConfirmOpen(false);
    setRetryError("");
    setRetrySuccess("");

    if (selectedNotificationId) {
      loadDetail();
    } else {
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
    const isCurrent = () => currentIdRef.current === targetId && retryGenRef.current === myGen;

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

  // ─── NOTIFICATION DETAIL VIEW (/staff/notifications/:id) ──────────────────
  if (selectedNotificationId) {
    if (detailLoading) {
      return (
        <div aria-busy="true" aria-label="Loading notification details" className="space-y-4">
          <Card>
            <CardContent className="pt-6 space-y-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-7 w-1/2" />
              <Skeleton className="h-24 w-full" />
            </CardContent>
          </Card>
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

    const isAnonymisedRecipient = detail.recipient === ANONYMISED_EMAIL_PLACEHOLDER;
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
      <section aria-labelledby="notification-detail-heading" className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={onBackToDirectory} className="-ml-2">
            &larr; Back to Notifications
          </Button>
          <Button variant="secondary" size="sm" onClick={loadDetail} disabled={retrying}>
            Refresh Notification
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

        <Card>
          <CardHeader className="border-b border-[var(--border-hairline)] pb-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <NotificationStatusBadge status={detail.status} />
                  {detail.isScheduledForRetry && (
                    <Badge tone="amber" dot={false}>
                      Scheduled Retry
                    </Badge>
                  )}
                </div>
                <h1
                  id="notification-detail-heading"
                  className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-2xl"
                >
                  {formatTypeLabel(detail.type)}
                </h1>
                <p className="font-mono text-xs text-[var(--text-muted)]">{detail.id}</p>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-5 space-y-6">
            <dl className="grid grid-cols-1 gap-4 text-[14px] sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-xs font-medium text-[var(--text-muted)]">Recipient</dt>
                <dd className="mt-0.5 font-medium text-[var(--text-primary)] break-all">
                  {formatRecipient(detail.recipient)}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium text-[var(--text-muted)]">CC Recipients</dt>
                <dd className="mt-0.5 font-medium text-[var(--text-primary)] break-all">
                  {ccRecipients.length > 0 ? ccRecipients.join(", ") : "None"}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium text-[var(--text-muted)]">Delivery Attempts</dt>
                <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                  {detail.attempts ?? 0} total ({detail.manualRetryCount ?? 0} manual{" "}
                  {detail.manualRetryCount === 1 ? "retry" : "retries"})
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium text-[var(--text-muted)]">Created</dt>
                <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                  {formatDateTime(detail.createdAt)}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium text-[var(--text-muted)]">Sent At</dt>
                <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                  {formatDateTime(detail.sentAt)}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium text-[var(--text-muted)]">Next Attempt</dt>
                <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                  {detail.nextAttemptAt ? formatDateTime(detail.nextAttemptAt) : "—"}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium text-[var(--text-muted)]">Last Attempt</dt>
                <dd className="mt-0.5 font-medium text-[var(--text-secondary)]">
                  {detail.lastAttemptAt ? formatDateTime(detail.lastAttemptAt) : "Not recorded"}
                </dd>
              </div>

              {detail.providerMessageId && (
                <div>
                  <dt className="text-xs font-medium text-[var(--text-muted)]">
                    Provider Message ID
                  </dt>
                  <dd className="mt-0.5 font-mono text-xs text-[var(--text-primary)] break-all">
                    {detail.providerMessageId}
                  </dd>
                </div>
              )}

              {detail.complaintReference && (
                <div>
                  <dt className="text-xs font-medium text-[var(--text-muted)]">
                    Linked Complaint
                  </dt>
                  <dd className="mt-0.5">
                    {onOpenComplaint && detail.complaintId ? (
                      <button
                        type="button"
                        onClick={() => onOpenComplaint(detail.complaintId)}
                        className="font-mono text-xs font-semibold text-[var(--accent-amber-ink)] hover:underline cursor-pointer"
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
                  <dt className="text-xs font-medium text-[var(--text-muted)]">Linked Feedback</dt>
                  <dd className="mt-0.5">
                    {onOpenFeedback && detail.feedbackId ? (
                      <button
                        type="button"
                        onClick={() => onOpenFeedback(detail.feedbackId)}
                        className="font-mono text-xs font-semibold text-[var(--accent-amber-ink)] hover:underline cursor-pointer"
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
          </CardContent>
        </Card>

        {/* Manual Retry Card */}
        <Card>
          <CardHeader className="border-b border-[var(--border-hairline)] pb-4">
            <CardTitle>Manual Delivery Retry</CardTitle>
            <CardDescription>
              Re-queue eligible failed notifications for immediate delivery. The server revalidates
              eligibility transactionally before scheduling a retry.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-5 space-y-4">
            {detail.canManualRetry ? (
              <Button
                variant="amber"
                loading={retrying}
                disabled={retrying}
                onClick={() => setRetryConfirmOpen(true)}
              >
                Retry Notification
              </Button>
            ) : (
              <Alert tone="info" title="Manual retry unavailable">
                {retryUnavailableReason}
              </Alert>
            )}
          </CardContent>
        </Card>

        <ConfirmDialog
          open={retryConfirmOpen}
          onClose={() => setRetryConfirmOpen(false)}
          onConfirm={handleConfirmRetry}
          title="Schedule manual notification retry?"
          description="This re-queues the failed notification for immediate delivery with a new provider idempotency key while preserving cumulative attempt history."
          confirmLabel="Confirm Retry"
          confirmVariant="amber"
          loading={retrying}
        />
      </section>
    );
  }

  // ─── DIRECTORY VIEW (/staff/notifications) ───────────────────────────────
  const hasActiveFilters = Boolean(
    statusFilter || typeFilter || appliedRecipient || createdFrom || createdTo
  );

  function handleApplyRecipient(event) {
    event.preventDefault();
    if (listLoadingRef.current) return;
    setAppliedRecipient(recipientInput.trim().toLowerCase());
    setPage(1);
  }

  function handleClearFilters() {
    if (listLoadingRef.current) return;
    setStatusFilter("");
    setTypeFilter("");
    setRecipientInput("");
    setAppliedRecipient("");
    setCreatedFrom("");
    setCreatedTo("");
    setPage(1);
  }

  function handleRefreshAll() {
    if (listLoadingRef.current) return;
    loadStats();
    loadDirectory();
  }

  return (
    <section aria-labelledby="notifications-ops-heading" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[var(--accent-amber-ink)] uppercase">
            Management Operations
          </p>
          <h1
            id="notifications-ops-heading"
            className="mt-1 text-2xl font-semibold tracking-[-0.025em] text-[var(--text-primary)]"
          >
            Notification Operations
          </h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
            Monitor transactional email delivery status, inspect sanitised errors, and retry
            eligible failed notifications.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          disabled={listLoading || statsLoading}
          onClick={handleRefreshAll}
        >
          Refresh
        </Button>
      </div>

      {/* Delivery Statistics */}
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
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="pt-4 space-y-2">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-7 w-12" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : stats ? (
        <section
          aria-label="Notification delivery statistics"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
        >
          <Card>
            <CardContent className="pt-4">
              <p className="text-xs font-medium text-[var(--text-muted)]">Total</p>
              <p className="mt-1 text-2xl font-semibold text-[var(--text-primary)]">
                {stats.total}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-4">
              <p className="text-xs font-medium text-[var(--text-muted)]">Sent</p>
              <p className="mt-1 text-2xl font-semibold text-[var(--semantic-success-text)]">
                {stats.sent}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-4">
              <p className="text-xs font-medium text-[var(--text-muted)]">Pending</p>
              <p className="mt-1 text-2xl font-semibold text-[var(--accent-amber-ink)]">
                {stats.pending}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                {stats.pendingScheduledRetry} scheduled retry
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-4">
              <p className="text-xs font-medium text-[var(--text-muted)]">Processing</p>
              <p className="mt-1 text-2xl font-semibold text-[var(--text-primary)]">
                {stats.processing}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-4">
              <p className="text-xs font-medium text-[var(--text-muted)]">Failed</p>
              <p className="mt-1 text-2xl font-semibold text-[var(--semantic-error-text)]">
                {stats.failed}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                {stats.failedRetryable} retryable &middot; {stats.failedInvalidContext} blocked
              </p>
            </CardContent>
          </Card>
        </section>
      ) : null}

      {/* Filters */}
      <Card>
        <CardContent className="pt-5 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Select
              id="notif-status-filter"
              label="Status"
              aria-label="Filter by status"
              value={statusFilter}
              disabled={listLoading}
              onChange={(e) => {
                if (listLoadingRef.current) return;
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              {NOTIFICATION_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>

            <Select
              id="notif-type-filter"
              label="Notification Type"
              aria-label="Filter by notification type"
              value={typeFilter}
              disabled={listLoading}
              onChange={(e) => {
                if (listLoadingRef.current) return;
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
              disabled={listLoading}
              onChange={(e) => {
                if (listLoadingRef.current) return;
                setCreatedFrom(e.target.value);
                setPage(1);
              }}
            />

            <Input
              id="notif-created-to"
              type="date"
              label="To Date"
              value={createdTo}
              disabled={listLoading}
              onChange={(e) => {
                if (listLoadingRef.current) return;
                setCreatedTo(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <form
            onSubmit={handleApplyRecipient}
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <Input
                id="notif-recipient-filter"
                type="email"
                label="Recipient Email (Exact Match)"
                value={recipientInput}
                disabled={listLoading}
                placeholder="recipient@example.com"
                onChange={(e) => setRecipientInput(e.target.value)}
              />
            </div>

            <div className="w-full sm:w-40">
              <Select
                id="notif-page-size"
                label="Rows per page"
                aria-label="Notifications per page"
                value={String(pageSize)}
                disabled={listLoading}
                onChange={(e) => {
                  if (listLoadingRef.current) return;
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

            <div className="flex items-center gap-2">
              <Button type="submit" variant="secondary" size="sm" disabled={listLoading}>
                Apply
              </Button>
              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={listLoading}
                  onClick={handleClearFilters}
                >
                  Clear Filters
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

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
          {/* Desktop table */}
          <div className="hidden md:block overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-xs)]">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[11px] font-semibold tracking-[0.06em] text-[var(--text-muted)] uppercase">
                  <th scope="col" className="px-5 py-3.5">
                    Type &amp; Reference
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Recipient
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Attempts
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right">
                    Created
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-[14px]">
                {notifications.map((n) => (
                  <tr
                    key={n.id}
                    className="group transition-colors duration-150 hover:bg-[var(--bg-subtle)]/55"
                  >
                    <td className="px-5 py-4 align-top">
                      <button
                        type="button"
                        onClick={() => onSelectNotification?.(n.id)}
                        className="block w-full text-left cursor-pointer focus:outline-none focus-visible:underline"
                      >
                        <p className="font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-amber-ink)] transition-colors">
                          {formatTypeLabel(n.type)}
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-[var(--text-muted)]">
                          {n.complaintReference || n.feedbackReference || n.id.slice(0, 8)}
                        </p>
                      </button>
                    </td>
                    <td className="px-4 py-4 align-top text-[13px] text-[var(--text-secondary)] break-all">
                      {formatRecipient(n.recipient)}
                      {n.ccCount > 0 && (
                        <span className="ml-1.5 text-xs text-[var(--text-muted)]">
                          (+{n.ccCount} CC)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-4 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <NotificationStatusBadge status={n.status} />
                        {n.canManualRetry && (
                          <Badge tone="amber" dot={false}>
                            Retryable
                          </Badge>
                        )}
                      </div>
                      {n.errorCode && (
                        <p className="mt-1 font-mono text-[11px] text-[var(--semantic-error-text)]">
                          {n.errorCode}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-4 align-top text-xs text-[var(--text-secondary)]">
                      {n.attempts ?? 0}
                      {n.manualRetryCount > 0 && (
                        <span className="block text-[11px] text-[var(--text-muted)]">
                          {n.manualRetryCount} manual
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4 align-top text-right whitespace-nowrap text-xs text-[var(--text-secondary)]">
                      {formatDateTime(n.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => onSelectNotification?.(n.id)}
                className="block w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 text-left shadow-[var(--shadow-xs)] hover:bg-[var(--bg-subtle)]/50 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium text-[var(--text-primary)]">
                    {formatTypeLabel(n.type)}
                  </span>
                  <NotificationStatusBadge status={n.status} />
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)] break-all">
                  {formatRecipient(n.recipient)}
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2.5 text-xs text-[var(--text-muted)]">
                  <span>Attempts: {n.attempts ?? 0}</span>
                  <span>{formatDateTime(n.createdAt)}</span>
                </div>
              </button>
            ))}
          </div>

          {/* Server-driven pagination */}
          <nav
            aria-label="Notifications pagination"
            className="flex flex-col gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-xs font-medium text-[var(--text-secondary)]">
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
