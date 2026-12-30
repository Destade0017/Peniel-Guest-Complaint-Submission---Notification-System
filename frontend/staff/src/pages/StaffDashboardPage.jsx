import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError, fetchStaffComplaints } from "../api/staffComplaints.js";
import { StatusBadge } from "@shared/components/StatusBadge.jsx";
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Input,
  Select,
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

const STATUS_TABS = Object.freeze([
  { value: "", label: "All" },
  { value: "SUBMITTED", label: "Submitted" },
  { value: "ASSIGNED", label: "Assigned" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "RESOLUTION_SUBMITTED", label: "Resolution Submitted" },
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

const DEFAULT_PAGE_SIZE = 20;

const DEPARTMENT_LABELS = Object.freeze(
  Object.fromEntries(CANONICAL_DEPARTMENT_OPTIONS.map((d) => [d.value, d.label]))
);

const COMPACT_DEPARTMENT_LABELS = Object.freeze({
  PPCM: "PPCM",
});

const BLOCK_LABELS = Object.freeze({
  ELIM: "Elim",
  BETHANY: "Bethany",
  EBENEZER: "Ebenezer",
});

export function formatDepartmentLabel(departmentKey) {
  if (!departmentKey) return "Unassigned";
  return DEPARTMENT_LABELS[departmentKey] || departmentKey;
}

function formatCompactDepartmentLabel(departmentKey) {
  if (!departmentKey) return "Unassigned";
  return COMPACT_DEPARTMENT_LABELS[departmentKey] || formatDepartmentLabel(departmentKey);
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
    month: "short",
    day: "numeric",
  });
}

function formatSuiteAndBlock(roomNumber, block) {
  const parts = [];
  if (roomNumber) parts.push(`Room ${roomNumber}`);
  const blockLabel = formatBlockLabel(block);
  if (blockLabel) parts.push(blockLabel);
  return parts.join(" · ");
}

function isImmediateAttentionStatus(status, canSeeOperationalFlags) {
  if (canSeeOperationalFlags) {
    return status === "SUBMITTED" || status === "RESOLUTION_SUBMITTED";
  }
  return status === "ASSIGNED";
}

function SearchIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      className="h-4 w-4"
    >
      <circle cx="9" cy="9" r="5.25" />
      <path strokeLinecap="round" d="m13 13 3.25 3.25" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      className="h-3.5 w-3.5 shrink-0"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16.25 10a6.25 6.25 0 1 1-1.83-4.42l1.83 1.83M16.25 4.25v3.16h-3.16"
      />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      className="h-3 w-3 shrink-0"
    >
      <rect x="4.5" y="9" width="11" height="7.5" rx="1.5" />
      <path strokeLinecap="round" d="M7 9V6.75a3 3 0 0 1 6 0V9" />
    </svg>
  );
}

export function StaffDashboardPage({ token, user, onSelectComplaint, onLogout }) {
  const canFilterByDepartment =
    user?.role === "MANAGEMENT" || user?.role === "FRONT_DESK";
  const canSeeOperationalFlags = canFilterByDepartment;

  const [complaints, setComplaints] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [statusFilter, setStatusFilter] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadingRef = useRef(false);
  const activeRequestIdRef = useRef(0);

  const hasServerFilters = Boolean(statusFilter || (canFilterByDepartment && deptFilter));
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const hasAnyFilters = Boolean(hasServerFilters || normalizedSearch);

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
      pageSize: DEFAULT_PAGE_SIZE,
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
  }, [token, canFilterByDepartment, statusFilter, deptFilter, page, reloadNonce, onLogout]);

  const visibleComplaints = useMemo(() => {
    if (!normalizedSearch) return complaints;
    return complaints.filter((c) => {
      const fields = [
        c.reference,
        c.subject,
        c.anonymisedAt ? "anonymised guest" : c.guestName,
        c.roomNumber,
        formatBlockLabel(c.block),
        formatDepartmentLabel(c.departmentKey),
      ];
      return fields.some(
        (field) => typeof field === "string" && field.toLowerCase().includes(normalizedSearch)
      );
    });
  }, [complaints, normalizedSearch]);

  function handleStatusChange(nextValue) {
    if (loadingRef.current) return;
    if (nextValue === statusFilter) return;
    setStatusFilter(nextValue);
    setPage(1);
  }

  function handleDepartmentChange(nextValue) {
    if (loadingRef.current) return;
    setDeptFilter(nextValue);
    setPage(1);
  }

  function handleClearAll() {
    setSearchQuery("");
    if (!hasServerFilters) return;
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

  const selectedStatusLabel =
    STATUS_TABS.find((tab) => tab.value === statusFilter)?.label ||
    COMPLAINT_STATUS_OPTIONS.find((opt) => opt.value === statusFilter)?.label ||
    statusFilter;
  const selectedDeptLabel = deptFilter ? formatDepartmentLabel(deptFilter) : "";

  const rangeStart =
    pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1;
  const rangeEnd = Math.min(pagination.total, pagination.page * pagination.pageSize);

  return (
    <section aria-labelledby="complaints-dashboard-heading" className="space-y-4">
      {/* Page Header (D3 desktop / D7 mobile) */}
      <div className="flex items-start justify-between gap-3 sm:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
            <h1
              id="complaints-dashboard-heading"
              className="text-[20px] font-semibold leading-tight tracking-[-0.025em] text-[var(--text-primary)] sm:text-[24px]"
            >
              Complaints
            </h1>
            {!loading && !error && (
              <>
                <span className="hidden text-[13.5px] font-medium text-[var(--text-tertiary)] tabular-nums md:inline">
                  {pagination.total} total
                </span>
                <span className="inline-flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-muted-surface)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--text-secondary)] tabular-nums md:hidden">
                  {pagination.total} total
                </span>
              </>
            )}
          </div>
          <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--text-secondary)] sm:text-[13px]">
            {canFilterByDepartment
              ? "Track, filter, and open guest complaints across departments."
              : user?.departmentKey
                ? `Assigned complaints for ${formatDepartmentLabel(user.departmentKey)}.`
                : "Complaints assigned to your department."}
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          disabled={loading}
          onClick={handleRetry}
          className="min-h-9 shrink-0"
        >
          <RefreshIcon />
          <span>Refresh</span>
        </Button>
      </div>

      {/* Desktop & Tablet Underline Status Tabs (D3) */}
      <div
        role="tablist"
        aria-label="Filter complaints by status"
        className="hidden border-b border-[var(--border-hairline)] md:flex md:items-center md:gap-5 md:overflow-x-auto"
      >
        {STATUS_TABS.map((tab) => {
          const isActive = statusFilter === tab.value;
          return (
            <button
              key={tab.value || "ALL"}
              type="button"
              role="tab"
              aria-selected={isActive}
              disabled={loading}
              onClick={() => handleStatusChange(tab.value)}
              className={[
                "relative -mb-px inline-flex min-h-10 shrink-0 items-center whitespace-nowrap border-b-2 px-0.5 pb-2.5 pt-1.5 text-[13px] transition-[color,border-color] duration-[var(--duration-fast)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2",
                isActive
                  ? "border-[var(--staff-navy)] font-semibold text-[var(--staff-navy)]"
                  : "border-transparent font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              <span>{tab.label}</span>
              {isActive && !loading && !error && (
                <span className="ml-1.5 text-[12px] font-medium text-[var(--text-tertiary)] tabular-nums">
                  ({pagination.total})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Search & Department Filter Toolbar (D3 / D7) */}
      <div role="region" aria-label="Filter complaints" className="space-y-3">
        <div
          className={`flex flex-col gap-2.5 sm:flex-row sm:items-center ${
            canFilterByDepartment ? "" : ""
          }`}
        >
          <div className="min-w-0 flex-1">
            <Input
              id="complaints-page-search"
              type="search"
              aria-label="Filter loaded complaints"
              placeholder="Filter this page by ref, issue, guest, or room..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              startAdornment={<SearchIcon />}
              endAdornment={
                searchQuery ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery("")}
                    className="inline-flex min-h-7 items-center rounded-[6px] px-2 py-0.5 text-[12px] font-medium text-[var(--text-tertiary)] hover:bg-[var(--bg-muted-surface)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--border-focus)] cursor-pointer"
                  >
                    Clear
                  </button>
                ) : null
              }
              className="rounded-[8px] text-ellipsis text-base sm:text-[13.5px]!"
            />
          </div>

          {canFilterByDepartment && (
            <div className="w-full shrink-0 sm:w-56">
              <Select
                id="complaints-department-filter"
                aria-label="Filter by department"
                value={deptFilter}
                disabled={loading}
                onChange={(e) => handleDepartmentChange(e.target.value)}
                className="rounded-[8px] text-base sm:text-[13.5px]!"
              >
                <option value="">Department: All</option>
                {CANONICAL_DEPARTMENT_OPTIONS.map((dept) => (
                  <option key={dept.value} value={dept.value}>
                    {dept.label}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>

        {/* Mobile Horizontal Status Filter Pills (D7) */}
        <div
          role="group"
          aria-label="Mobile status filters"
          className="flex items-center gap-2 overflow-x-auto pb-1 md:hidden"
        >
          {STATUS_TABS.map((tab) => {
            const isActive = statusFilter === tab.value;
            return (
              <button
                key={tab.value || "ALL"}
                type="button"
                aria-pressed={isActive}
                disabled={loading}
                onClick={() => handleStatusChange(tab.value)}
                className={[
                  "min-h-9 shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition-colors duration-[var(--duration-fast)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-60",
                  isActive
                    ? "border-[var(--staff-navy)] bg-[var(--staff-navy)] text-white"
                    : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted-surface)]",
                ].join(" ")}
              >
                {tab.label}
                {isActive && !loading && !error ? ` (${pagination.total})` : ""}
              </button>
            );
          })}
        </div>

        {/* Active Filter Chips & Honest Page-Scope Notice */}
        {(hasAnyFilters || normalizedSearch) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-[12px]">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                Active:
              </span>
              {statusFilter && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleStatusChange("")}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted-surface)] cursor-pointer disabled:opacity-60"
                >
                  <span>Status: {selectedStatusLabel}</span>
                  <span aria-hidden="true" className="text-[var(--text-tertiary)]">&times;</span>
                </button>
              )}
              {canFilterByDepartment && deptFilter && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleDepartmentChange("")}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted-surface)] cursor-pointer disabled:opacity-60"
                >
                  <span>Department: {selectedDeptLabel}</span>
                  <span aria-hidden="true" className="text-[var(--text-tertiary)]">&times;</span>
                </button>
              )}
              {normalizedSearch && (
                <span className="inline-flex items-center rounded-full border border-[var(--staff-navy-border)] bg-[var(--staff-navy-tint)] px-2.5 py-1 font-medium text-[var(--staff-navy)] tabular-nums">
                  Filtering loaded page ({visibleComplaints.length} of {complaints.length} shown)
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={loading && hasServerFilters}
              onClick={handleClearAll}
              className="inline-flex min-h-8 shrink-0 items-center rounded-[6px] px-2 text-[12px] font-semibold text-[var(--staff-navy)] hover:bg-[var(--bg-muted-surface)] focus-visible:outline-2 focus-visible:outline-[var(--border-focus)] cursor-pointer disabled:opacity-60"
            >
              Clear all
            </button>
          </div>
        )}
      </div>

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
        <TableSkeleton rows={6} columns={5} />
      ) : complaints.length === 0 ? (
        <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
          <EmptyState
            title="No complaints found"
            description={
              hasServerFilters
                ? "No complaints match the currently selected status or department filters."
                : user?.role === "DEPARTMENT"
                  ? "There are currently no complaints assigned to your department."
                  : "Submitted guest complaints will appear here."
            }
            action={
              hasServerFilters ? (
                <Button variant="secondary" size="sm" onClick={handleClearAll}>
                  Clear all
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : visibleComplaints.length === 0 ? (
        <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
          <EmptyState
            title="No matching complaints on this page"
            description="Page search filters only the currently loaded page. Clear search or use status/department filters and pagination to inspect other records."
            action={
              <Button variant="secondary" size="sm" onClick={() => setSearchQuery("")}>
                Clear search
              </Button>
            }
          />
        </div>
      ) : (
        <>
          {/* Desktop & Tablet Flat Queue Table (D3) */}
          <div className="hidden overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] md:block">
            <table className="w-full table-fixed border-collapse text-left">
              <caption className="sr-only">Guest complaints queue</caption>
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                  <th scope="col" className="w-[32%] px-3 py-3 lg:px-3.5 xl:w-[38%] xl:px-4 whitespace-nowrap">
                    Reference &amp; Issue
                  </th>
                  <th scope="col" className="w-[18%] px-2 py-3 lg:px-2.5 xl:w-[19%] xl:px-3 whitespace-nowrap">
                    Guest &amp; Suite
                  </th>
                  <th scope="col" className="w-[15%] px-2 py-3 lg:px-2.5 xl:w-[14%] xl:px-3 whitespace-nowrap">
                    Department
                  </th>
                  <th scope="col" className="w-[24%] px-2 py-3 lg:px-2.5 xl:w-[19%] xl:px-3 whitespace-nowrap">
                    Status
                  </th>
                  <th scope="col" className="w-[11%] px-3 py-3 lg:px-3.5 xl:w-[10%] xl:px-4 text-right whitespace-nowrap">
                    Updated
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
                {visibleComplaints.map((c) => {
                  const suiteText = formatSuiteAndBlock(c.roomNumber, c.block);
                  const needsGuestUpdate = Boolean(
                    canSeeOperationalFlags && c.awaitingGuestCommunication
                  );
                  const fullDeptLabel = formatDepartmentLabel(c.departmentKey);
                  const compactDeptLabel = formatCompactDepartmentLabel(c.departmentKey);
                  const isImmediate = isImmediateAttentionStatus(
                    c.status,
                    canSeeOperationalFlags
                  );

                  return (
                    <tr
                      key={c.id}
                      tabIndex={0}
                      role="link"
                      onClick={() => onSelectComplaint?.(c.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectComplaint?.(c.id);
                        }
                      }}
                      className="group cursor-pointer transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-row-selected)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--staff-navy)]"
                    >
                      <td
                        className={`px-3 py-3.5 lg:px-3.5 xl:px-4 align-top min-w-0 border-l-[2.5px] ${
                          isImmediate
                            ? "border-l-[var(--staff-gold)]"
                            : "border-l-transparent"
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-block rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[12px] font-semibold text-[var(--text-primary)] tabular-nums whitespace-nowrap">
                            {c.reference}
                          </span>
                          {needsGuestUpdate && (
                            <Badge tone="amber" dot={false}>
                              Awaiting Update
                            </Badge>
                          )}
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-[13.5px] font-medium leading-snug text-[var(--text-primary)] group-hover:text-[var(--staff-navy)] transition-colors">
                          {c.subject}
                        </p>
                      </td>

                      <td className="px-2 py-3.5 lg:px-2.5 xl:px-3 align-top min-w-0">
                        {c.anonymisedAt ? (
                          <span className="inline-flex max-w-full items-center gap-1 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-muted-surface)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                            <LockIcon />
                            <span className="truncate">Anonymised Guest</span>
                          </span>
                        ) : (
                          <p className="truncate font-medium text-[var(--text-primary)]">
                            {c.guestName || "Guest"}
                          </p>
                        )}
                        {suiteText && (
                          <p className="mt-0.5 truncate text-[12px] text-[var(--text-tertiary)]">
                            {suiteText}
                          </p>
                        )}
                      </td>

                      <td
                        className="px-2 py-3.5 lg:px-2.5 xl:px-3 align-top truncate text-[12.5px] font-medium text-[var(--text-secondary)]"
                        title={fullDeptLabel}
                      >
                        {compactDeptLabel}
                      </td>

                      <td className="px-2 py-3.5 lg:px-2.5 xl:px-3 align-top whitespace-nowrap">
                        <StatusBadge status={c.status} />
                      </td>

                      <td className="px-3 py-3.5 lg:px-3.5 xl:px-4 align-top text-right whitespace-nowrap text-[12px] text-[var(--text-tertiary)] tabular-nums">
                        <span className="inline-flex items-center justify-end gap-1">
                          <span>{formatDate(c.updatedAt || c.createdAt)}</span>
                          <svg
                            viewBox="0 0 20 20"
                            fill="currentColor"
                            aria-hidden="true"
                            className="h-3.5 w-3.5 text-[var(--text-tertiary)] opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--staff-navy)] group-hover:opacity-100"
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

            {/* Integrated Pagination Footer (D3) */}
            <nav
              aria-label="Complaints pagination"
              className="flex items-center justify-between gap-3 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 px-4 py-3"
            >
              <p className="text-[12px] font-medium text-[var(--text-secondary)] tabular-nums">
                Showing {rangeStart}&ndash;{rangeEnd} of {pagination.total} complaints &middot; Page{" "}
                {pagination.page} of {pagination.totalPages}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-9"
                  disabled={loading || pagination.page <= 1}
                  onClick={() => handlePageChange(pagination.page - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-9"
                  disabled={loading || pagination.page >= pagination.totalPages}
                  onClick={() => handlePageChange(pagination.page + 1)}
                >
                  Next
                </Button>
              </div>
            </nav>
          </div>

          {/* Mobile Stacked Cards (D7) */}
          <div className="space-y-2.5 md:hidden">
            {visibleComplaints.map((c) => {
              const needsGuestUpdate = Boolean(
                canSeeOperationalFlags && c.awaitingGuestCommunication
              );
              const suiteText = formatSuiteAndBlock(c.roomNumber, c.block);
              const isImmediate = isImmediateAttentionStatus(
                c.status,
                canSeeOperationalFlags
              );

              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectComplaint?.(c.id)}
                  className={`group block w-full rounded-[12px] border border-[var(--border-hairline)] border-l-[3px] bg-[var(--bg-elevated)] p-3.5 text-left transition-colors hover:bg-[var(--bg-row-selected)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--staff-navy)] cursor-pointer ${
                    isImmediate
                      ? "border-l-[var(--staff-gold)]"
                      : "border-l-transparent"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                    <span className="rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[12px] font-semibold text-[var(--text-primary)] tabular-nums whitespace-nowrap">
                      {c.reference}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={c.status} />
                      {needsGuestUpdate && (
                        <Badge tone="amber" dot={false}>
                          Awaiting Update
                        </Badge>
                      )}
                    </div>
                  </div>

                  <p className="mt-2 text-[13.5px] font-semibold leading-snug text-[var(--text-primary)] break-words">
                    {c.subject}
                  </p>

                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--border-hairline)]/60 pt-2 text-[12px]">
                    <span className="min-w-0 truncate text-[var(--text-secondary)]">
                      {[
                        suiteText || (c.anonymisedAt ? "Anonymised Guest" : ""),
                        formatCompactDepartmentLabel(c.departmentKey),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[var(--text-tertiary)] tabular-nums">
                      <span>{formatDate(c.updatedAt || c.createdAt)}</span>
                      <svg
                        viewBox="0 0 20 20"
                        fill="currentColor"
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)] opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--staff-navy)] group-hover:opacity-100"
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

            <nav
              aria-label="Mobile complaints pagination"
              className="flex flex-col gap-2.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-3"
            >
              <p className="text-center text-[12.5px] font-medium text-[var(--text-secondary)] tabular-nums">
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="md"
                  disabled={loading || pagination.page <= 1}
                  onClick={() => handlePageChange(pagination.page - 1)}
                  className="min-h-10 flex-1"
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  disabled={loading || pagination.page >= pagination.totalPages}
                  onClick={() => handlePageChange(pagination.page + 1)}
                  className="min-h-10 flex-1"
                >
                  Next
                </Button>
              </div>
            </nav>
          </div>
        </>
      )}
    </section>
  );
}
