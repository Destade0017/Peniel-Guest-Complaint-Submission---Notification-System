import { useEffect, useState } from "react";
import { fetchStaffFeedback } from "../api/feedback.js";
import {
  FEEDBACK_KINDS,
  FEEDBACK_KIND_LABELS,
  FEEDBACK_STATUSES,
  FEEDBACK_STATUS_LABELS,
  FEEDBACK_TOPICS,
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
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Guest Feedback</h2>
          <p className="text-xs text-slate-500">
            Signed in as {user.email} ({user.role})
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Sign Out
        </button>
      </div>

      <form onSubmit={handleReferenceSubmit} className="mt-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          <input
            type="search"
            aria-label="Search by reference"
            value={referenceInput}
            onChange={(e) => setReferenceInput(e.target.value)}
            placeholder="Search by feedback reference (e.g. PFB-...)"
            maxLength={40}
            className="min-w-[200px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            Search
          </button>
          {(hasActiveFilters || referenceInput) && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Clear Filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All Statuses</option>
            {FEEDBACK_STATUSES.map((status) => (
              <option key={status} value={status}>
                {FEEDBACK_STATUS_LABELS[status]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by topic"
            value={topicFilter}
            onChange={(e) => {
              setTopicFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All Topics</option>
            {FEEDBACK_TOPICS.map((topic) => (
              <option key={topic} value={topic}>
                {topic}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by kind"
            value={kindFilter}
            onChange={(e) => {
              setKindFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All Kinds</option>
            {FEEDBACK_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {FEEDBACK_KIND_LABELS[kind]}
              </option>
            ))}
          </select>

          <div className="flex flex-col gap-1">
            <label htmlFor="feedback-from-date" className="text-xs font-medium text-slate-600">
              From Date
            </label>
            <input
              id="feedback-from-date"
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="feedback-to-date" className="text-xs font-medium text-slate-600">
              To Date
            </label>
            <input
              id="feedback-to-date"
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-semibold text-red-800 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {loading && items.length === 0 ? (
        <p className="mt-6 text-sm text-slate-500">Loading feedback...</p>
      ) : !error && items.length === 0 ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-stone-50 p-6 text-center text-sm text-slate-600">
          {hasActiveFilters
            ? "No feedback matches the selected filters."
            : "No guest feedback has been submitted yet."}
        </div>
      ) : (
        <>
          {loading && (
            <p className="mt-4 text-xs font-medium text-slate-500">Updating feedback list...</p>
          )}
          <div className="mt-5 divide-y divide-slate-200">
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
                  className="flex w-full flex-col gap-2 py-4 text-left transition hover:bg-stone-50 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-800">
                        {item.reference}
                      </span>
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
                        {FEEDBACK_KIND_LABELS[item.kind] || item.kind}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                        {item.topic}
                      </span>
                      {item.rating !== null && item.rating !== undefined && (
                        <span className="text-xs font-semibold text-amber-700">
                          Rating: {item.rating}/5
                        </span>
                      )}
                    </div>

                    <p className="mt-1.5 text-sm text-slate-800">
                      {truncateMessage(item.message)}
                    </p>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      {hasIdentity ? (
                        <>
                          <span>{item.guestName || "Guest"}</span>
                          {locationParts.length > 0 && (
                            <span>&bull; {locationParts.join(" · ")}</span>
                          )}
                          {canViewContactInfo && item.email && <span>&bull; {item.email}</span>}
                          {canViewContactInfo && item.phone && <span>&bull; {item.phone}</span>}
                        </>
                      ) : (
                        <span className="italic text-slate-500">Anonymous guest</span>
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
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-xs text-slate-600">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading || pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={loading || pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
