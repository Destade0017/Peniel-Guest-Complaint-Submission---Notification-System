import { useEffect, useRef, useState } from "react";
import { ApiError, fetchStaffComplaints } from "../api/staffComplaints.js";
import { StatusBadge } from "@shared/components/StatusBadge.jsx";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Select,
  Skeleton,
  TableSkeleton,
} from "@shared/components/ui/index.js";

export const COMPLAINT_STATUS_OPTIONS = Object.freeze([
  { value: "SUBMITTED", label: "Submitted" },
  { value: "ASSIGNED", label: "Assigned" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "RESOLUTION_SUBMITTED", label: "Resolution Submitted" },
  { value: "RESOLVED", label: "Resolved (Legacy)" },
  { value: "CLOSED", label: "Closed" },
  { value: "REJECTED", label: "Rejected" },
]);

export const CANONICAL_DEPARTMENT_OPTIONS = Object.freeze([
  { value: "PPCM", label: "People, Process & Culture (PPCM)" },
  { value: "OPERATIONS", label: "Operations" },
  { value: "IT", label: "IT" },
  { value: "SECURITY", label: "Security" },
  { value: "ACCOUNTS", label: "Accounts" },
  { value: "AUDIT", label: "Audit" },
  { value: "FOOD_AND_BEVERAGE", label: "Food & Beverage" },
  { value: "LAUNDRY", label: "Laundry" },
  { value: "HOUSEKEEPING", label: "Housekeeping" },
  { value: "FACILITY", label: "Facility" },
]);

const PAGE_SIZE_OPTIONS = Object.freeze([10, 20, 50]);

const DEPARTMENT_LABELS = Object.freeze(
  Object.fromEntries(CANONICAL_DEPARTMENT_OPTIONS.map((d) => [d.value, d.label]))
);

const BLOCK_LABELS = Object.freeze({
  ELIM: "Elim",
  BETHANY: "Bethany",
  EBENEZER: "Ebenezer",
});

export function formatDepartmentLabel(departmentKey) {
  if (!departmentKey) return "Unassigned";
  return DEPARTMENT_LABELS[departmentKey] || departmentKey;
}

function formatBlockLabel(block) {
  if (!block) return "";
  return BLOCK_LABELS[block] || block;
}

function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatRoomAndBlock(roomNumber, block) {
  const parts = [];
  if (roomNumber) parts.push(`Room ${roomNumber}`);
  const blockLabel = formatBlockLabel(block);
  if (blockLabel) parts.push(`${blockLabel} Block`);
  return parts.join(" · ");
}

const OPEN_COMPLAINT_STATUSES = new Set([
  "SUBMITTED",
  "ASSIGNED",
  "IN_PROGRESS",
  "RESOLUTION_SUBMITTED",
]);

function SummaryStatCard({ label, value, caption, tone = "neutral" }) {
  const toneClasses =
    tone === "error"
      ? "border-[var(--semantic-error-border)] bg-[var(--semantic-error-bg)]/55"
      : tone === "warning"
        ? "border-[var(--brand-brass-border)] bg-[var(--brand-brass-tint)]/60"
        : tone === "pine"
          ? "border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)]/55"
          : "border-[var(--border-hairline)] bg-[var(--bg-elevated)]";

  const valueColor =
    tone === "error"
      ? "text-[var(--semantic-error-text)]"
      : tone === "warning"
        ? "text-[var(--brand-brass-ink)]"
        : tone === "pine"
          ? "text-[var(--brand-pine)]"
          : "text-[var(--text-primary)]";

  return (
    <div
      className={`min-w-0 rounded-xl border px-4 py-3.5 shadow-[var(--shadow-xs)] transition-colors ${toneClasses}`}
    >
      <p className="truncate text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
        {label}
      </p>
      <p className={`mt-1.5 font-mono text-2xl font-semibold tracking-tight tabular-nums ${valueColor}`}>
        {value}
      </p>
      <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">{caption}</p>
    </div>
  );
}

export function StaffDashboardPage({ token, user, onSelectComplaint, onLogout }) {
  const canFilterByDepartment =
    user?.role === "MANAGEMENT" || user?.role === "FRONT_DESK";
  const canSeeGuestContact = canFilterByDepartment;

  const [complaints, setComplaints] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 1,
  });
  const [statusFilter, setStatusFilter] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadingRef = useRef(false);
  const activeRequestIdRef = useRef(0);

  const hasActiveFilters = Boolean(statusFilter || (canFilterByDepartment && deptFilter));

  useEffect(() => {
    let cancelled = false;
    const reqId = activeRequestIdRef.current + 1;
    activeRequestIdRef.current = reqId;
    loadingRef.current = true;
    setLoading(true);
    setError("");

    fetchStaffComplaints(token, {
      status: statusFilter || undefined,
      departmentKey: canFilterByDepartment && deptFilter ? deptFilter : undefined,
      page,
      pageSize,
    })
      .then(({ items, pagination: nextPagination }) => {
        if (cancelled || activeRequestIdRef.current !== reqId) return;
        setComplaints(items);
        setPagination(nextPagination);
      })
      .catch((err) => {
        if (cancelled || activeRequestIdRef.current !== reqId) return;
        if (err instanceof ApiError && err.status === 401) {
          onLogout?.("Your session has expired. Please sign in again.");
          return;
        }
        setError(err?.message || "Failed to load complaints. Please try again.");
      })
      .finally(() => {
        if (!cancelled && activeRequestIdRef.current === reqId) {
          loadingRef.current = false;
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token, canFilterByDepartment, statusFilter, deptFilter, page, pageSize, reloadNonce, onLogout]);

  function handleStatusChange(nextValue) {
    if (loadingRef.current) return;
    setStatusFilter(nextValue);
    setPage(1);
  }

  function handleDepartmentChange(nextValue) {
    if (loadingRef.current) return;
    setDeptFilter(nextValue);
    setPage(1);
  }

  function handlePageSizeChange(nextValue) {
    if (loadingRef.current) return;
    const parsed = Number(nextValue);
    if (!PAGE_SIZE_OPTIONS.includes(parsed)) return;
    setPageSize(parsed);
    setPage(1);
  }

  function handleClearFilters() {
    if (loadingRef.current) return;
    setStatusFilter("");
    setDeptFilter("");
    setPage(1);
  }

  function handleRetry() {
    if (loadingRef.current) return;
    setReloadNonce((n) => n + 1);
  }

  function handlePageChange(nextPage) {
    if (loadingRef.current) return;
    if (nextPage < 1 || nextPage > pagination.totalPages || nextPage === page) return;
    setPage(nextPage);
  }

  const pageSubtitle =
    user?.role === "MANAGEMENT"
      ? "Review, assign, and oversee all guest complaints across Peniel departments."
      : user?.role === "FRONT_DESK"
        ? "Track all guest complaints and coordinate timely guest communication."
        : `Complaints currently assigned to ${formatDepartmentLabel(user?.departmentKey)}.`;

  const isMultiPage = pagination.totalPages > 1;
  const openCount = complaints.filter((c) => OPEN_COMPLAINT_STATUSES.has(c.status)).length;
  const awaitingUpdateCount = canSeeGuestContact
    ? complaints.filter((c) => Boolean(c.awaitingGuestCommunication)).length
    : 0;
  const escalatedCount = canSeeGuestContact
    ? complaints.filter((c) => Boolean(c.escalationRequestedAt && !c.escalationAcknowledgedAt))
        .length
    : 0;
  const inProgressCount = complaints.filter((c) => c.status === "IN_PROGRESS").length;
  const resolutionReviewCount = complaints.filter(
    (c) => c.status === "RESOLUTION_SUBMITTED"
  ).length;

  const totalScopeCaption = hasActiveFilters
    ? "Matching active filters"
    : user?.role === "MANAGEMENT"
      ? "Across all departments"
      : user?.role === "FRONT_DESK"
        ? "Property-wide queue"
        : `Assigned to ${formatDepartmentLabel(user?.departmentKey)}`;

  const summaryCards = canSeeGuestContact
    ? [
        {
          label: hasActiveFilters ? "Matching Queue" : "Total Complaints",
          value: pagination.total,
          caption: totalScopeCaption,
          tone: "neutral",
        },
        {
          label: "Active Queue",
          value: openCount,
          caption: isMultiPage ? "Open on this page" : "Open & awaiting closure",
          tone: openCount > 0 ? "pine" : "neutral",
        },
        {
          label: "Awaiting Update",
          value: awaitingUpdateCount,
          caption: isMultiPage ? "Guest follow-up (this page)" : "Pending guest follow-up",
          tone: awaitingUpdateCount > 0 ? "warning" : "neutral",
        },
        {
          label: "Escalated",
          value: escalatedCount,
          caption: isMultiPage ? "Unacknowledged (this page)" : "Requires attention",
          tone: escalatedCount > 0 ? "error" : "neutral",
        },
      ]
    : [
        {
          label: hasActiveFilters ? "Matching Queue" : "Assigned Total",
          value: pagination.total,
          caption: totalScopeCaption,
          tone: "neutral",
        },
        {
          label: "Active Queue",
          value: openCount,
          caption: isMultiPage ? "Open on this page" : "Open in department",
          tone: openCount > 0 ? "pine" : "neutral",
        },
        {
          label: "In Progress",
          value: inProgressCount,
          caption: isMultiPage ? "Active work (this page)" : "Currently being worked",
          tone: "neutral",
        },
        {
          label: "Resolution Review",
          value: resolutionReviewCount,
          caption: isMultiPage ? "Pending approval (this page)" : "Awaiting management review",
          tone: resolutionReviewCount > 0 ? "warning" : "neutral",
        },
      ];

  const selectedStatusLabel =
    COMPLAINT_STATUS_OPTIONS.find((opt) => opt.value === statusFilter)?.label || statusFilter;
  const selectedDeptLabel = deptFilter ? formatDepartmentLabel(deptFilter) : "";

  return (
    <section aria-labelledby="complaints-dashboard-heading" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[var(--brand-brass-ink)] uppercase">
            Operational Overview
          </p>
          <h1
            id="complaints-dashboard-heading"
            className="mt-1 text-2xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-[28px]"
          >
            Guest Complaints
          </h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">{pageSubtitle}</p>
        </div>

        {!loading && !error && (
          <div className="flex items-center gap-2 self-start sm:self-end">
            <span className="inline-flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] shadow-[var(--shadow-xs)] tabular-nums">
              {pagination.total} {pagination.total === 1 ? "complaint" : "complaints"}
            </span>
          </div>
        )}
      </div>

      {/* Role-aware operational workload summary (strictly derived from authorized backend payload) */}
      {!error && (
        <div
          role="region"
          aria-label="Complaints overview summary"
          className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 sm:gap-4 lg:grid-cols-4"
        >
          {loading
            ? Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3.5 shadow-[var(--shadow-xs)]"
                  aria-hidden="true"
                >
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="mt-2.5 h-7 w-12" />
                  <Skeleton className="mt-2 h-3 w-32" />
                </div>
              ))
            : summaryCards.map((card) => (
                <SummaryStatCard
                  key={card.label}
                  label={card.label}
                  value={card.value}
                  caption={card.caption}
                  tone={card.tone}
                />
              ))}
        </div>
      )}

      <Card className="rounded-xl" role="region" aria-label="Filter complaints">
        <CardContent className="pt-5">
          <div
            className={`grid grid-cols-1 gap-3 sm:grid-cols-2 lg:items-end ${
              canFilterByDepartment
                ? "lg:grid-cols-[1fr_1fr_160px_auto]"
                : "lg:grid-cols-[1fr_180px_auto]"
            }`}
          >
            <Select
              id="complaints-status-filter"
              label="Status"
              aria-label="Filter by status"
              value={statusFilter}
              disabled={loading}
              onChange={(e) => handleStatusChange(e.target.value)}
            >
              <option value="">All Statuses</option>
              {COMPLAINT_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>

            {canFilterByDepartment && (
              <Select
                id="complaints-department-filter"
                label="Department"
                aria-label="Filter by department"
                value={deptFilter}
                disabled={loading}
                onChange={(e) => handleDepartmentChange(e.target.value)}
              >
                <option value="">All Departments</option>
                {CANONICAL_DEPARTMENT_OPTIONS.map((dept) => (
                  <option key={dept.value} value={dept.value}>
                    {dept.label}
                  </option>
                ))}
              </Select>
            )}

            <Select
              id="complaints-page-size"
              label="Rows per page"
              aria-label="Complaints per page"
              value={String(pageSize)}
              disabled={loading}
              onChange={(e) => handlePageSizeChange(e.target.value)}
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={String(size)}>
                  {size} per page
                </option>
              ))}
            </Select>

            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={loading}
                  onClick={handleClearFilters}
                >
                  Clear Filters
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                disabled={loading}
                onClick={handleRetry}
              >
                Refresh
              </Button>
            </div>
          </div>

          {hasActiveFilters && (
            <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-3 text-xs text-[var(--text-secondary)]">
              <span className="font-medium text-[var(--text-tertiary)]">Active filters:</span>
              {statusFilter && (
                <span className="inline-flex items-center rounded-md border border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)] px-2 py-0.5 font-medium text-[var(--brand-pine)]">
                  Status: {selectedStatusLabel}
                </span>
              )}
              {canFilterByDepartment && deptFilter && (
                <span className="inline-flex items-center rounded-md border border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)] px-2 py-0.5 font-medium text-[var(--brand-pine)]">
                  Department: {selectedDeptLabel}
                </span>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {error && (
        <Alert
          tone="error"
          title="Unable to load complaints"
          action={
            <Button variant="secondary" size="sm" disabled={loading} onClick={handleRetry}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      {loading ? (
        <TableSkeleton rows={5} columns={5} />
      ) : complaints.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-xs)]">
          <EmptyState
            title="No complaints found"
            description={
              hasActiveFilters
                ? "No complaints match the currently selected status or department filters."
                : user?.role === "DEPARTMENT"
                  ? "There are currently no complaints assigned to your department."
                  : "Submitted guest complaints will appear here."
            }
            action={
              hasActiveFilters ? (
                <Button variant="secondary" size="sm" onClick={handleClearFilters}>
                  Clear Filters
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Desktop / Tablet structured table */}
          <div className="hidden md:block overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-xs)]">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">Guest complaints queue</caption>
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                  <th scope="col" className="px-5 py-3.5">
                    Reference &amp; Subject
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Guest
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Department
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right">
                    Submitted
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-[14px]">
                {complaints.map((c) => {
                  const locationText = formatRoomAndBlock(c.roomNumber, c.block);
                  const isEscalated = Boolean(
                    canSeeGuestContact && c.escalationRequestedAt && !c.escalationAcknowledgedAt
                  );
                  const needsGuestUpdate = Boolean(
                    canSeeGuestContact && c.awaitingGuestCommunication
                  );
                  const rowAccent = isEscalated
                    ? "border-l-[3px] border-l-[var(--semantic-error-solid)]"
                    : needsGuestUpdate
                      ? "border-l-[3px] border-l-[var(--brand-brass)]"
                      : "border-l-[3px] border-l-transparent";

                  return (
                    <tr
                      key={c.id}
                      className={`group transition-colors duration-150 hover:bg-[var(--bg-subtle)]/60 ${rowAccent}`}
                    >
                      <td className="px-5 py-4 align-top">
                        <button
                          type="button"
                          onClick={() => onSelectComplaint(c.id)}
                          className="block w-full rounded-md text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] focus-visible:ring-offset-2"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                              {c.reference}
                            </span>
                            {isEscalated && (
                              <Badge tone="error" dot={false}>
                                Escalated
                              </Badge>
                            )}
                            {needsGuestUpdate && (
                              <Badge tone="amber" dot={false}>
                                Awaiting Update
                              </Badge>
                            )}
                          </div>
                          <p className="mt-1 font-medium text-[var(--text-primary)] group-hover:text-[var(--brand-pine)] transition-colors">
                            {c.subject}
                          </p>
                          {c.categoryLabel && (
                            <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
                              {c.categoryLabel}
                            </p>
                          )}
                        </button>
                      </td>

                      <td className="px-4 py-4 align-top">
                        <p className="font-medium text-[var(--text-primary)]">
                          {c.anonymisedAt ? "Anonymised Guest" : c.guestName || "Guest"}
                        </p>
                        {locationText && (
                          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                            {locationText}
                          </p>
                        )}
                        {canSeeGuestContact && !c.anonymisedAt && (c.email || c.phone) && (
                          <p className="mt-1 break-words text-xs text-[var(--text-tertiary)]">
                            {[c.email, c.phone].filter(Boolean).join(" · ")}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-4 align-top">
                        <span className="inline-flex items-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/80 px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]">
                          {formatDepartmentLabel(c.departmentKey)}
                        </span>
                      </td>

                      <td className="px-4 py-4 align-top">
                        <StatusBadge status={c.status} />
                      </td>

                      <td className="px-5 py-4 align-top text-right whitespace-nowrap text-xs text-[var(--text-secondary)] tabular-nums">
                        <span className="inline-flex items-center justify-end gap-1.5">
                          <span>{formatDate(c.createdAt)}</span>
                          <svg
                            viewBox="0 0 20 20"
                            fill="currentColor"
                            aria-hidden="true"
                            className="h-3.5 w-3.5 text-[var(--text-tertiary)] opacity-50 transition-all group-hover:translate-x-0.5 group-hover:text-[var(--brand-pine)] group-hover:opacity-100"
                          >
                            <path
                              fillRule="evenodd"
                              d="M7.22 4.22a.75.75 0 0 1 1.06 0l5.25 5.25a.75.75 0 0 1 0 1.06l-5.25 5.25a.75.75 0 1 1-1.06-1.06L11.94 10 7.22 5.28a.75.75 0 0 1 0-1.06Z"
                              clipRule="evenodd"
                            />
                          </svg>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked cards */}
          <div className="space-y-3 md:hidden">
            {complaints.map((c) => {
              const locationText = formatRoomAndBlock(c.roomNumber, c.block);
              const isEscalated = Boolean(
                canSeeGuestContact && c.escalationRequestedAt && !c.escalationAcknowledgedAt
              );
              const needsGuestUpdate = Boolean(
                canSeeGuestContact && c.awaitingGuestCommunication
              );
              const cardAccent = isEscalated
                ? "border-l-[3px] border-l-[var(--semantic-error-solid)]"
                : needsGuestUpdate
                  ? "border-l-[3px] border-l-[var(--brand-brass)]"
                  : "";

              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectComplaint(c.id)}
                  className={`block w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 text-left shadow-[var(--shadow-xs)] transition-colors hover:bg-[var(--bg-subtle)]/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] focus-visible:ring-offset-2 cursor-pointer ${cardAccent}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                      {c.reference}
                    </span>
                    <StatusBadge status={c.status} />
                  </div>

                  <p className="mt-2 text-[15px] font-medium leading-snug text-[var(--text-primary)]">
                    {c.subject}
                  </p>

                  {c.categoryLabel && (
                    <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
                      {c.categoryLabel}
                    </p>
                  )}

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)]">
                      {c.anonymisedAt ? "Anonymised Guest" : c.guestName || "Guest"}
                    </span>
                    {locationText && <span>· {locationText}</span>}
                  </div>

                  {canSeeGuestContact && !c.anonymisedAt && (c.email || c.phone) && (
                    <p className="mt-1 break-words text-xs text-[var(--text-tertiary)]">
                      {[c.email, c.phone].filter(Boolean).join(" · ")}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2.5 text-xs text-[var(--text-tertiary)]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/80 px-2 py-0.5 font-medium text-[var(--text-secondary)]">
                        {formatDepartmentLabel(c.departmentKey)}
                      </span>
                      {isEscalated && (
                        <Badge tone="error" dot={false}>
                          Escalated
                        </Badge>
                      )}
                      {needsGuestUpdate && (
                        <Badge tone="amber" dot={false}>
                          Awaiting Update
                        </Badge>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <span>{formatDate(c.createdAt)}</span>
                      <svg
                        viewBox="0 0 20 20"
                        fill="currentColor"
                        aria-hidden="true"
                        className="h-3.5 w-3.5 text-[var(--text-tertiary)]"
                      >
                        <path
                          fillRule="evenodd"
                          d="M7.22 4.22a.75.75 0 0 1 1.06 0l5.25 5.25a.75.75 0 0 1 0 1.06l-5.25 5.25a.75.75 0 1 1-1.06-1.06L11.94 10 7.22 5.28a.75.75 0 0 1 0-1.06Z"
                          clipRule="evenodd"
                        />
                      </svg>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Server-driven pagination */}
          <nav
            aria-label="Complaints pagination"
            className="flex flex-col gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-5 py-3.5 shadow-[var(--shadow-xs)] sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={loading || pagination.page <= 1}
                onClick={() => handlePageChange(pagination.page - 1)}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={loading || pagination.page >= pagination.totalPages}
                onClick={() => handlePageChange(pagination.page + 1)}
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
