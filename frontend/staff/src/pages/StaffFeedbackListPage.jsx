import { useEffect, useState } from "react";
import { fetchStaffFeedback } from "../api/staffFeedback.js";
import {
  FEEDBACK_KINDS,
  FEEDBACK_KIND_LABELS,
  FEEDBACK_STATUSES,
  FEEDBACK_STATUS_LABELS,
  FEEDBACK_TOPICS,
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
  EmptyState,
  Input,
  Select,
  Skeleton,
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

function truncateMessage(message, maxLength = 140) {
  if (!message) return "";
  const normalized = String(message).trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

function formatBlock(block) {
  if (!block) return "";
  return BLOCK_LABELS[block] || block;
}

export function StaffFeedbackListPage({ token, user, onSelectFeedback, onLogout }) {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 0,
  });

  const [referenceInput, setReferenceInput] = useState("");
  const [appliedReference, setAppliedReference] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [topicFilter, setTopicFilter] = useState("");
  const [kindFilter, setKindFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const canViewContactInfo = user?.role === "MANAGEMENT" || user?.role === "FRONT_DESK";

  const hasActiveFilters = Boolean(
    appliedReference || statusFilter || topicFilter || kindFilter || fromDate || toDate
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");

    fetchStaffFeedback(token, {
      page,
      status: statusFilter || undefined,
      topic: topicFilter || undefined,
      kind: kindFilter || undefined,
      from: fromDate || undefined,
      to: toDate || undefined,
      reference: appliedReference || undefined,
    })
      .then((data) => {
        if (cancelled) return;
        setItems(Array.isArray(data?.items) ? data.items : []);
        setPagination(
          data?.pagination || {
            page,
            pageSize: 20,
            total: 0,
            totalPages: 0,
          }
        );
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 401) {
          onLogout?.();
          return;
        }
        setError(err?.message || "Failed to load feedback. Please try again.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    token,
    page,
    statusFilter,
    topicFilter,
    kindFilter,
    fromDate,
    toDate,
    appliedReference,
    reloadKey,
    onLogout,
  ]);

  function handleReferenceSubmit(event) {
    event.preventDefault();
    setPage(1);
    setAppliedReference(referenceInput.trim());
  }

  function handleClearFilters() {
    setReferenceInput("");
    setAppliedReference("");
    setStatusFilter("");
    setTopicFilter("");
    setKindFilter("");
    setFromDate("");
    setToDate("");
    setPage(1);
  }

  return (
    <section aria-label="Guest Feedback" className="space-y-6">
      <Card>
        <CardHeader className="border-b border-[var(--border-hairline)] pb-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent-amber-ink)]">
                Guest Experience
              </p>
              <CardTitle className="mt-1 text-xl">Guest Feedback</CardTitle>
              <CardDescription className="mt-1">
                Review guest compliments, suggestions, and general observations across the property.
              </CardDescription>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={loading}
              onClick={() => setReloadKey((k) => k + 1)}
            >
              Refresh
            </Button>
          </div>
        </CardHeader>

        <CardContent className="pt-5 space-y-5">
          <form onSubmit={handleReferenceSubmit} className="space-y-3">
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[200px] flex-1">
                <Input
                  id="feedback-reference-search"
                  type="search"
                  aria-label="Search by reference"
                  value={referenceInput}
                  onChange={(e) => setReferenceInput(e.target.value)}
                  placeholder="Search by feedback reference (e.g. FB-...)"
                  maxLength={40}
                />
              </div>
              <Button type="submit" variant="primary" size="md" disabled={loading}>
                Search
              </Button>
              {(hasActiveFilters || referenceInput) && (
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={handleClearFilters}
                >
                  Clear Filters
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Select
                id="feedback-status-filter"
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Statuses</option>
                {FEEDBACK_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {FEEDBACK_STATUS_LABELS[status]}
                  </option>
                ))}
              </Select>

              <Select
                id="feedback-topic-filter"
                aria-label="Filter by topic"
                value={topicFilter}
                onChange={(e) => {
                  setTopicFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Topics</option>
                {FEEDBACK_TOPICS.map((topic) => (
                  <option key={topic} value={topic}>
                    {topic}
                  </option>
                ))}
              </Select>

              <Select
                id="feedback-kind-filter"
                aria-label="Filter by kind"
                value={kindFilter}
                onChange={(e) => {
                  setKindFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Kinds</option>
                {FEEDBACK_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {FEEDBACK_KIND_LABELS[kind]}
                  </option>
                ))}
              </Select>

              <Input
                id="feedback-from-date"
                label="From Date"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
              />

              <Input
                id="feedback-to-date"
                label="To Date"
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </form>

          {error && (
            <Alert
              tone="error"
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setReloadKey((k) => k + 1)}
                >
                  Retry
                </Button>
              }
            >
              {error}
            </Alert>
          )}

          {loading && items.length === 0 ? (
            <div className="space-y-3 py-2" aria-busy="true">
              <p className="text-sm text-[var(--text-muted)]">Loading feedback...</p>
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : !error && items.length === 0 ? (
            <EmptyState
              title={hasActiveFilters ? "No matching feedback" : "No guest feedback yet"}
              description={
                hasActiveFilters
                  ? "No feedback matches the selected filters."
                  : "No guest feedback has been submitted yet."
              }
              action={
                hasActiveFilters ? (
                  <Button variant="secondary" size="sm" onClick={handleClearFilters}>
                    Clear Filters
                  </Button>
                ) : null
              }
            />
          ) : (
            <>
              {loading && (
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  Updating feedback list...
                </p>
              )}
              <div className="divide-y divide-[var(--border-hairline)]">
                {items.map((item) => {
                  const locationParts = [
                    item.roomNumber ? `Room ${item.roomNumber}` : null,
                    item.block ? `${formatBlock(item.block)} Block` : null,
                  ].filter(Boolean);

                  const hasIdentity = Boolean(
                    item.guestName ||
                      locationParts.length > 0 ||
                      (canViewContactInfo && (item.email || item.phone))
                  );

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectFeedback(item.id)}
                      className="flex w-full flex-col gap-2.5 rounded-xl px-2 py-4 text-left cursor-pointer transition-[background-color] duration-150 hover:bg-[var(--bg-subtle)]/70 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                            {item.reference}
                          </span>
                          <Badge tone="amber" dot={false}>
                            {FEEDBACK_KIND_LABELS[item.kind] || item.kind}
                          </Badge>
                          <Badge tone="neutral" dot={false}>
                            {item.topic}
                          </Badge>
                          {item.rating !== null && item.rating !== undefined && (
                            <span className="text-xs font-semibold text-[var(--accent-amber-ink)]">
                              Rating: {item.rating}/5
                            </span>
                          )}
                        </div>

                        <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-primary)]">
                          {truncateMessage(item.message)}
                        </p>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)]">
                          {hasIdentity ? (
                            <>
                              <span className="font-medium text-[var(--text-secondary)]">
                                {item.guestName || "Guest"}
                              </span>
                              {locationParts.length > 0 && (
                                <span>&bull; {locationParts.join(" · ")}</span>
                              )}
                              {canViewContactInfo && item.email && <span>&bull; {item.email}</span>}
                              {canViewContactInfo && item.phone && <span>&bull; {item.phone}</span>}
                            </>
                          ) : (
                            <span className="italic text-[var(--text-muted)]">Anonymous guest</span>
                          )}
                          {item.createdAt && <span>&bull; {formatLagosDate(item.createdAt)}</span>}
                        </div>
                      </div>

                      <div className="shrink-0">
                        <FeedbackStatusBadge status={item.status} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {pagination.total > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4 text-xs text-[var(--text-secondary)]">
              <span>
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={loading || pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={loading || pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
