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

const KIND_BADGE_TONES = Object.freeze({
  COMPLIMENT: "sage",
  SUGGESTION: "info",
  GENERAL: "amber",
});

const KIND_ACCENT_CLASSES = Object.freeze({
  COMPLIMENT: "border-l-[3px] border-l-[var(--brand-pine)]",
  SUGGESTION: "border-l-[3px] border-l-[var(--semantic-info-text)]",
  GENERAL: "border-l-[3px] border-l-[var(--brand-brass)]",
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
    <section aria-labelledby="staff-feedback-heading" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--brand-brass-ink)]">
            Guest Experience
          </p>
          <h1
            id="staff-feedback-heading"
            className="mt-1 text-2xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-[28px]"
          >
            Guest Feedback
          </h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
            Review guest compliments, suggestions, and general observations across the property.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-end">
          {!loading && !error && (
            <span className="inline-flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] shadow-[var(--shadow-xs)] tabular-nums">
              {pagination.total} {pagination.total === 1 ? "entry" : "entries"}
            </span>
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={loading}
            onClick={() => setReloadKey((k) => k + 1)}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <Card className="rounded-xl" role="region" aria-label="Filter feedback">
        <CardContent className="pt-5">
          <form onSubmit={handleReferenceSubmit} className="space-y-4">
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
                  variant="ghost"
                  size="md"
                  onClick={handleClearFilters}
                >
                  Clear Filters
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
              <Select
                id="feedback-status-filter"
                label="Status"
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
                label="Topic"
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
                label="Feedback Type"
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

            {hasActiveFilters && (
              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-3 text-xs text-[var(--text-secondary)]">
                <span className="font-medium text-[var(--text-tertiary)]">Active filters:</span>
                {appliedReference && (
                  <span className="inline-flex items-center rounded-md border border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)] px-2 py-0.5 font-mono font-medium text-[var(--brand-pine)]">
                    Ref: {appliedReference}
                  </span>
                )}
                {statusFilter && (
                  <span className="inline-flex items-center rounded-md border border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)] px-2 py-0.5 font-medium text-[var(--brand-pine)]">
                    Status: {FEEDBACK_STATUS_LABELS[statusFilter] || statusFilter}
                  </span>
                )}
                {topicFilter && (
                  <span className="inline-flex items-center rounded-md border border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)] px-2 py-0.5 font-medium text-[var(--brand-pine)]">
                    Topic: {topicFilter}
                  </span>
                )}
                {kindFilter && (
                  <span className="inline-flex items-center rounded-md border border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)] px-2 py-0.5 font-medium text-[var(--brand-pine)]">
                    Type: {FEEDBACK_KIND_LABELS[kindFilter] || kindFilter}
                  </span>
                )}
                {(fromDate || toDate) && (
                  <span className="inline-flex items-center rounded-md border border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)] px-2 py-0.5 font-medium text-[var(--brand-pine)] tabular-nums">
                    Dates: {fromDate || "Any"} → {toDate || "Any"}
                  </span>
                )}
              </div>
            )}
          </form>
        </CardContent>
      </Card>

      {error && (
        <Alert
          tone="error"
          title="Unable to load feedback"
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
        <div
          className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-[var(--shadow-xs)]"
          aria-busy="true"
        >
          <p className="text-sm text-[var(--text-tertiary)]">Loading feedback...</p>
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : !error && items.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-xs)]">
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
        </div>
      ) : (
        <div className="space-y-4">
          {loading && (
            <p className="text-xs font-medium text-[var(--text-tertiary)]">
              Updating feedback list...
            </p>
          )}
          <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-xs)] divide-y divide-[var(--border-hairline)]">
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

              const kindTone = KIND_BADGE_TONES[item.kind] || "amber";
              const kindAccent = KIND_ACCENT_CLASSES[item.kind] || KIND_ACCENT_CLASSES.GENERAL;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectFeedback(item.id)}
                  className={`group flex w-full flex-col gap-3 px-5 py-4 text-left cursor-pointer transition-colors duration-150 hover:bg-[var(--bg-subtle)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--border-focus)] sm:flex-row sm:items-start sm:justify-between ${kindAccent}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--text-primary)]">
                        {item.reference}
                      </span>
                      <Badge tone={kindTone} dot={false}>
                        {FEEDBACK_KIND_LABELS[item.kind] || item.kind}
                      </Badge>
                      <Badge tone="neutral" dot={false}>
                        {item.topic}
                      </Badge>
                      {item.rating !== null && item.rating !== undefined && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-[var(--brand-brass-border)] bg-[var(--brand-brass-tint)]/70 px-2 py-0.5 text-xs font-semibold text-[var(--brand-brass-ink)] tabular-nums">
                          <span aria-hidden="true">&#9733;</span>
                          <span>Rating: {item.rating}/5</span>
                        </span>
                      )}
                    </div>

                    <p className="mt-2 text-[14px] leading-relaxed text-[var(--text-primary)] group-hover:text-[var(--brand-pine)] transition-colors break-words">
                      {truncateMessage(item.message)}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-tertiary)]">
                      {hasIdentity ? (
                        <>
                          <span className="font-medium text-[var(--text-secondary)]">
                            {item.guestName || "Guest"}
                          </span>
                          {locationParts.length > 0 && (
                            <span>&bull; {locationParts.join(" · ")}</span>
                          )}
                          {canViewContactInfo && item.email && (
                            <span className="break-all">&bull; {item.email}</span>
                          )}
                          {canViewContactInfo && item.phone && (
                            <span className="tabular-nums">&bull; {item.phone}</span>
                          )}
                        </>
                      ) : (
                        <span className="italic text-[var(--text-tertiary)]">Anonymous guest</span>
                      )}
                      {item.createdAt && (
                        <span className="tabular-nums">
                          &bull; {formatLagosDate(item.createdAt)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-2 sm:justify-end">
                    <FeedbackStatusBadge status={item.status} />
                    <svg
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      aria-hidden="true"
                      className="h-4 w-4 text-[var(--text-tertiary)] opacity-50 transition-all group-hover:translate-x-0.5 group-hover:text-[var(--brand-pine)] group-hover:opacity-100"
                    >
                      <path
                        fillRule="evenodd"
                        d="M7.22 4.22a.75.75 0 0 1 1.06 0l5.25 5.25a.75.75 0 0 1 0 1.06l-5.25 5.25a.75.75 0 1 1-1.06-1.06L11.94 10 7.22 5.28a.75.75 0 0 1 0-1.06Z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </div>
                </button>
              );
            })}
          </div>

          {pagination.total > 0 && (
            <nav
              aria-label="Feedback pagination"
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
            </nav>
          )}
        </div>
      )}
    </section>
  );
}
