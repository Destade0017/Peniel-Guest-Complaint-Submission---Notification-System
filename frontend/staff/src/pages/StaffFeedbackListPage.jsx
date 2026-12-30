import { useCallback, useEffect, useRef, useState } from "react";
import { fetchStaffFeedback } from "../api/staffFeedback.js";
import {
  FEEDBACK_KINDS,
  FEEDBACK_KIND_LABELS,
  FEEDBACK_STATUSES,
  FEEDBACK_STATUS_LABELS,
  FEEDBACK_TOPICS,
} from "../utils/feedbackConfig.js";
import { FeedbackStatusBadge } from "../components/FeedbackStatusBadge.jsx";
import { FeedbackDetailWorkspace } from "../components/feedback/FeedbackDetailWorkspace.jsx";
import {
  Alert,
  Button,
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

const PAGE_SIZE_OPTIONS = Object.freeze([10, 20, 50]);
const DEFAULT_PAGE_SIZE = 20;

const SUMMARY_STATUS_CARDS = Object.freeze([
  { status: "NEW", label: "New" },
  { status: "ACTION_REQUIRED", label: "Action Required" },
  { status: "REVIEWED", label: "Reviewed" },
]);

const STATUS_PILL_OPTIONS = Object.freeze([
  { value: "", label: "All" },
  ...FEEDBACK_STATUSES.map((status) => ({
    value: status,
    label: FEEDBACK_STATUS_LABELS[status] || status,
  })),
]);

function readSelectedFromUrl() {
  if (typeof window === "undefined") return "";
  try {
    return new URLSearchParams(window.location.search).get("selected") || "";
  } catch {
    return "";
  }
}

function buildFeedbackUrlWithSelected(id) {
  if (typeof window === "undefined") return "/feedback";
  const url = new URL(window.location.href);
  if (id) {
    url.searchParams.set("selected", id);
  } else {
    url.searchParams.delete("selected");
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

function pushSelectedUrl(id) {
  if (typeof window === "undefined") return;
  const next = buildFeedbackUrlWithSelected(id);
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== current) {
    window.history.pushState({}, "", next);
  }
}

function replaceSelectedUrl(id) {
  if (typeof window === "undefined") return;
  const next = buildFeedbackUrlWithSelected(id);
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== current) {
    window.history.replaceState({}, "", next);
  }
}

const SPLIT_PANE_MEDIA_QUERY = "(min-width: 1280px)";

function useFeedbackViewportMode() {
  const getIsDesktop = () => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return true;
    }
    return window.matchMedia(SPLIT_PANE_MEDIA_QUERY).matches;
  };

  const [isDesktop, setIsDesktop] = useState(getIsDesktop);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return undefined;
    }
    const mq = window.matchMedia(SPLIT_PANE_MEDIA_QUERY);
    const handleChange = (event) => setIsDesktop(event.matches);
    setIsDesktop(mq.matches);

    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", handleChange);
      return () => mq.removeEventListener("change", handleChange);
    }
    if (typeof mq.addListener === "function") {
      mq.addListener(handleChange);
      return () => mq.removeListener(handleChange);
    }
    return undefined;
  }, []);

  return isDesktop ? "desktop" : "compact";
}

function formatShortLagosDate(isoValue) {
  if (!isoValue) return "";
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-NG", {
      timeZone: "Africa/Lagos",
      month: "short",
      day: "numeric",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function truncateMessage(message, maxLength = 180) {
  if (!message) return "";
  const normalized = String(message).trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

function formatBlock(block) {
  if (!block) return "";
  return BLOCK_LABELS[block] || block;
}

function ChevronLeftIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      className="h-3.5 w-3.5"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M12.5 5 7.5 10l5 5" />
    </svg>
  );
}

function ChevronRightIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      className="h-3.5 w-3.5"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 5 12.5 10l-5 5" />
    </svg>
  );
}

function ArrowLeftIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      className="h-3.5 w-3.5"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.5 10h-11m0 0 4.5-4.5M4.5 10l4.5 4.5" />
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
      className="h-3.5 w-3.5"
    >
      <path strokeLinecap="round" d="M4 6h12M6.5 10h7M8.5 14h3" />
    </svg>
  );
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
      strokeWidth={1.7}
      className="h-3.5 w-3.5"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15.8 8.2A6 6 0 1 0 16 12m-.2-3.8V4.5m0 3.7h-3.5"
      />
    </svg>
  );
}

export function StaffFeedbackListPage({ token, user, onSelectFeedback, onLogout }) {
  const viewportMode = useFeedbackViewportMode();
  const isDesktop = viewportMode === "desktop";

  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });

  const [summaryCounts, setSummaryCounts] = useState({
    NEW: null,
    ACTION_REQUIRED: null,
    REVIEWED: null,
  });
  const [summaryReloadKey, setSummaryReloadKey] = useState(0);

  const [referenceInput, setReferenceInput] = useState("");
  const [appliedReference, setAppliedReference] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [topicFilter, setTopicFilter] = useState("");
  const [kindFilter, setKindFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [selectedId, setSelectedId] = useState(() => readSelectedFromUrl());
  const [compactDetailOpen, setCompactDetailOpen] = useState(() => Boolean(readSelectedFromUrl()));

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const mountedRef = useRef(true);
  const listReqIdRef = useRef(0);
  const summaryReqIdRef = useRef(0);
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const isDesktopRef = useRef(isDesktop);
  isDesktopRef.current = isDesktop;
  const userChangedQueryRef = useRef(false);
  const initialSelectionPreservedRef = useRef(Boolean(readSelectedFromUrl()));

  const canViewContactInfo = user?.role === "MANAGEMENT" || user?.role === "FRONT_DESK";

  const secondaryFilterCount = [
    topicFilter,
    kindFilter,
    fromDate,
    toDate,
    pageSize !== DEFAULT_PAGE_SIZE ? String(pageSize) : "",
  ].filter(Boolean).length;

  const hasActiveFilters = Boolean(
    appliedReference ||
      statusFilter ||
      topicFilter ||
      kindFilter ||
      fromDate ||
      toDate ||
      pageSize !== DEFAULT_PAGE_SIZE
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      listReqIdRef.current += 1;
      summaryReqIdRef.current += 1;
    };
  }, []);

  // Browser Back/Forward synchronization for ?selected=<id>
  useEffect(() => {
    const handlePopState = () => {
      const nextId = readSelectedFromUrl();
      setSelectedId(nextId);
      setCompactDetailOpen(Boolean(nextId));
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Server-backed summary strip counts (NEW, ACTION_REQUIRED, REVIEWED)
  useEffect(() => {
    const reqId = summaryReqIdRef.current + 1;
    summaryReqIdRef.current = reqId;

    Promise.all(
      SUMMARY_STATUS_CARDS.map(({ status }) =>
        fetchStaffFeedback(token, { status, page: 1, pageSize: 1 })
          .then((data) => [status, Number(data?.pagination?.total ?? 0)])
          .catch((err) => {
            if (err?.status === 401) {
              throw err;
            }
            return [status, null];
          })
      )
    )
      .then((entries) => {
        if (!mountedRef.current || summaryReqIdRef.current !== reqId) return;
        const nextCounts = {
          NEW: null,
          ACTION_REQUIRED: null,
          REVIEWED: null,
        };
        entries.forEach(([status, count]) => {
          nextCounts[status] = count;
        });
        setSummaryCounts(nextCounts);
      })
      .catch((err) => {
        if (!mountedRef.current || summaryReqIdRef.current !== reqId) return;
        if (err?.status === 401) {
          onLogout?.();
        }
      });
  }, [token, summaryReloadKey, onLogout]);

  // Main feedback list fetch with strict stale-response guard
  useEffect(() => {
    const reqId = listReqIdRef.current + 1;
    listReqIdRef.current = reqId;

    setLoading(true);
    setError("");

    fetchStaffFeedback(token, {
      page,
      pageSize,
      status: statusFilter || undefined,
      topic: topicFilter || undefined,
      kind: kindFilter || undefined,
      from: fromDate || undefined,
      to: toDate || undefined,
      reference: appliedReference || undefined,
    })
      .then((data) => {
        if (!mountedRef.current || listReqIdRef.current !== reqId) return;

        const nextItems = Array.isArray(data?.items) ? data.items : [];
        const nextPagination = data?.pagination || {
          page,
          pageSize,
          total: nextItems.length,
          totalPages: nextItems.length > 0 ? 1 : 0,
        };

        setItems(nextItems);
        setPagination(nextPagination);

        const currentSelected = selectedIdRef.current;
        const currentIsInList = Boolean(
          currentSelected && nextItems.some((item) => item.id === currentSelected)
        );

        if (userChangedQueryRef.current) {
          userChangedQueryRef.current = false;
          if (isDesktopRef.current) {
            if (!currentIsInList) {
              const fallbackId = nextItems[0]?.id || "";
              setSelectedId(fallbackId);
              replaceSelectedUrl(fallbackId);
            }
          } else if (!currentIsInList) {
            setCompactDetailOpen(false);
            setSelectedId("");
            replaceSelectedUrl("");
          }
        } else if (isDesktopRef.current) {
          if (!currentSelected) {
            const firstId = nextItems[0]?.id || "";
            if (firstId) {
              setSelectedId(firstId);
              replaceSelectedUrl(firstId);
            }
          } else if (!currentIsInList && !initialSelectionPreservedRef.current) {
            const fallbackId = nextItems[0]?.id || "";
            setSelectedId(fallbackId);
            replaceSelectedUrl(fallbackId);
          }
        }

        initialSelectionPreservedRef.current = false;
      })
      .catch((err) => {
        if (!mountedRef.current || listReqIdRef.current !== reqId) return;
        if (err?.status === 401) {
          onLogout?.();
          return;
        }
        setError(err?.message || "Failed to load feedback. Please try again.");
      })
      .finally(() => {
        if (!mountedRef.current || listReqIdRef.current !== reqId) return;
        setLoading(false);
      });
  }, [
    token,
    page,
    pageSize,
    statusFilter,
    topicFilter,
    kindFilter,
    fromDate,
    toDate,
    appliedReference,
    reloadKey,
    onLogout,
  ]);

  function markQueryChanged() {
    userChangedQueryRef.current = true;
    initialSelectionPreservedRef.current = false;
  }

  function handleSelectRow(id) {
    if (!id) return;
    setSelectedId(id);
    pushSelectedUrl(id);
    if (!isDesktop) {
      setCompactDetailOpen(true);
    }
  }

  function handleBackToList() {
    setCompactDetailOpen(false);
    setSelectedId("");
    pushSelectedUrl("");
  }

  function handleStatusChange(nextStatus) {
    markQueryChanged();
    setStatusFilter(nextStatus);
    setPage(1);
    if (!isDesktop) {
      setCompactDetailOpen(false);
    }
  }

  function handleReferenceSubmit(event) {
    event.preventDefault();
    markQueryChanged();
    setPage(1);
    setAppliedReference(referenceInput.trim());
    if (!isDesktop) {
      setCompactDetailOpen(false);
    }
  }

  function handleClearFilters() {
    markQueryChanged();
    setReferenceInput("");
    setAppliedReference("");
    setStatusFilter("");
    setTopicFilter("");
    setKindFilter("");
    setFromDate("");
    setToDate("");
    setPageSize(DEFAULT_PAGE_SIZE);
    setPage(1);
    if (!isDesktop) {
      setCompactDetailOpen(false);
    }
  }

  function handleRefresh() {
    setReloadKey((k) => k + 1);
    setSummaryReloadKey((k) => k + 1);
  }

  const handleFeedbackUpdated = useCallback(
    (updated) => {
      setSummaryReloadKey((k) => k + 1);
      if (!updated?.id) return;

      if (statusFilter && updated.status !== statusFilter) {
        const currentItems = itemsRef.current;
        const idx = currentItems.findIndex((item) => item.id === updated.id);
        const remaining = currentItems.filter((item) => item.id !== updated.id);
        setItems(remaining);

        if (selectedIdRef.current === updated.id) {
          const nextItem =
            idx >= 0 ? remaining[Math.min(idx, remaining.length - 1)] : remaining[0];
          const nextId = nextItem?.id || "";
          setSelectedId(nextId);
          replaceSelectedUrl(nextId);
          if (!isDesktopRef.current && !nextId) {
            setCompactDetailOpen(false);
          }
        }
        setReloadKey((k) => k + 1);
      } else {
        setItems((prev) =>
          prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
        );
      }
    },
    [statusFilter]
  );

  const rangeStart =
    pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1;
  const rangeEnd = Math.min(pagination.total, pagination.page * pagination.pageSize);

  const selectedIndex = items.findIndex((item) => item.id === selectedId);
  const canStepPrev = selectedIndex > 0;
  const canStepNext = selectedIndex >= 0 && selectedIndex < items.length - 1;

  const showListPane = isDesktop || !compactDetailOpen || !selectedId;
  const showDetailPane = isDesktop || (compactDetailOpen && Boolean(selectedId));

  const detailHeaderActions = selectedId ? (
    <div className="flex items-center gap-1.5">
      <div className="inline-flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
        <button
          type="button"
          aria-label="Previous feedback"
          disabled={!canStepPrev}
          onClick={() => canStepPrev && handleSelectRow(items[selectedIndex - 1].id)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-l-[7px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--border-focus)]"
        >
          <ChevronLeftIcon />
        </button>
        <span className="h-4 w-px bg-[var(--border-hairline)]" aria-hidden="true" />
        <button
          type="button"
          aria-label="Next feedback"
          disabled={!canStepNext}
          onClick={() => canStepNext && handleSelectRow(items[selectedIndex + 1].id)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-r-[7px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--border-focus)]"
        >
          <ChevronRightIcon />
        </button>
      </div>
      <Button
        variant="secondary"
        size="sm"
        aria-label="Open full feedback view"
        onClick={() => onSelectFeedback?.(selectedId)}
        className="min-h-8 h-8 px-2.5 text-xs whitespace-nowrap"
      >
        Full &#8599;
      </Button>
    </div>
  ) : null;

  return (
    <section aria-labelledby="staff-feedback-heading" className="min-w-0">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_440px] xl:items-start">
        {/* LEFT PANE — Guest Feedback List & Controls */}
        {showListPane && (
          <div className="min-w-0 space-y-3.5 sm:space-y-4">
            {/* Heading Row */}
            <div className="flex items-start justify-between gap-3 sm:items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
                  <h1
                    id="staff-feedback-heading"
                    className="text-[20px] font-semibold leading-tight tracking-[-0.025em] text-[var(--text-primary)] sm:text-[24px]"
                  >
                    Guest Feedback
                  </h1>
                  {!loading && !error && (
                    <>
                      <span className="hidden text-[13.5px] font-medium text-[var(--text-tertiary)] tabular-nums md:inline">
                        {pagination.total} {pagination.total === 1 ? "entry" : "entries"}
                      </span>
                      <span className="inline-flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-muted-surface)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--text-secondary)] tabular-nums md:hidden">
                        {pagination.total} {pagination.total === 1 ? "entry" : "entries"}
                      </span>
                    </>
                  )}
                </div>
                <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--text-secondary)] sm:text-[13px]">
                  Review guest compliments, suggestions, and general observations.
                </p>
              </div>

              <Button
                variant="secondary"
                size="sm"
                disabled={loading}
                onClick={handleRefresh}
                className="min-h-9 shrink-0"
              >
                <RefreshIcon />
                <span>Refresh</span>
              </Button>
            </div>

            {/* Segmented Server-Backed Status Summary Strip */}
            <div
              role="group"
              aria-label="Feedback status summary"
              className="grid grid-cols-3 divide-x divide-[var(--border-hairline)] overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-xs)]"
            >
              {SUMMARY_STATUS_CARDS.map(({ status, label }) => {
                const isActive = statusFilter === status;
                const count = summaryCounts[status];
                return (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleStatusChange(isActive ? "" : status)}
                    className={`flex flex-col items-start justify-between border-t-2 px-3 py-2.5 text-left transition-colors cursor-pointer sm:px-4 sm:py-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--border-focus)] ${
                      isActive
                        ? "border-t-[var(--staff-navy)] bg-[var(--bg-row-selected)]"
                        : "border-t-transparent bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    <span className="text-[10px] font-semibold uppercase leading-tight tracking-[0.05em] text-[var(--text-tertiary)] sm:text-[11px] sm:tracking-[0.06em]">
                      {label}
                    </span>
                    <span
                      className={`mt-1.5 text-[20px] font-semibold leading-none tracking-[-0.02em] tabular-nums sm:text-[22px] ${
                        isActive ? "text-[var(--staff-navy)]" : "text-[var(--text-primary)]"
                      }`}
                    >
                      {count === null ? "—" : count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* D5 Status Filter Pills */}
            <div
              role="group"
              aria-label="Filter by status"
              className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0"
            >
              {STATUS_PILL_OPTIONS.map((pill) => {
                const isActive = statusFilter === pill.value;
                return (
                  <button
                    key={pill.value || "ALL"}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleStatusChange(pill.value)}
                    className={`inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer sm:min-h-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                      isActive
                        ? "border-[var(--staff-navy)] bg-[var(--staff-navy)] text-white"
                        : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            {/* Search & Collapsible Secondary Filters */}
            <div
              role="region"
              aria-label="Filter feedback"
              className="space-y-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 shadow-[var(--shadow-xs)] sm:p-3.5"
            >
              <form onSubmit={handleReferenceSubmit} className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <Input
                      id="feedback-reference-search"
                      type="search"
                      aria-label="Search by reference"
                      value={referenceInput}
                      onChange={(e) => setReferenceInput(e.target.value)}
                      placeholder="Search reference (FB-...)"
                      maxLength={40}
                      startAdornment={<SearchIcon />}
                      className="rounded-[8px] text-ellipsis text-base sm:text-[13.5px]!"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button type="submit" variant="primary" size="md" disabled={loading} className="min-h-9">
                      Search
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="md"
                      aria-expanded={filtersOpen}
                      aria-controls="feedback-secondary-filters"
                      onClick={() => setFiltersOpen((open) => !open)}
                      className="min-h-9"
                    >
                      <SlidersIcon />
                      <span>Filters</span>
                      {secondaryFilterCount > 0 && (
                        <span className="ml-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--staff-navy)] px-1 text-[10px] font-semibold text-white tabular-nums">
                          {secondaryFilterCount}
                        </span>
                      )}
                    </Button>
                    {(hasActiveFilters || referenceInput) && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="md"
                        onClick={handleClearFilters}
                        className="min-h-9"
                      >
                        Clear Filters
                      </Button>
                    )}
                  </div>
                </div>

                {filtersOpen && (
                  <div
                    id="feedback-secondary-filters"
                    className="grid grid-cols-1 gap-3 border-t border-[var(--border-hairline)] pt-3 sm:grid-cols-2 xl:grid-cols-3"
                  >
                    <Select
                      id="feedback-topic-filter"
                      label="Topic"
                      aria-label="Filter by topic"
                      value={topicFilter}
                      onChange={(e) => {
                        markQueryChanged();
                        setTopicFilter(e.target.value);
                        setPage(1);
                      }}
                      className="rounded-[8px] text-base sm:text-[13.5px]!"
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
                        markQueryChanged();
                        setKindFilter(e.target.value);
                        setPage(1);
                      }}
                      className="rounded-[8px] text-base sm:text-[13.5px]!"
                    >
                      <option value="">All Kinds</option>
                      {FEEDBACK_KINDS.map((kind) => (
                        <option key={kind} value={kind}>
                          {FEEDBACK_KIND_LABELS[kind]}
                        </option>
                      ))}
                    </Select>

                    <Select
                      id="feedback-page-size"
                      label="Rows per page"
                      aria-label="Rows per page"
                      value={String(pageSize)}
                      onChange={(e) => {
                        markQueryChanged();
                        setPageSize(Number(e.target.value) || DEFAULT_PAGE_SIZE);
                        setPage(1);
                      }}
                      className="rounded-[8px] text-base sm:text-[13.5px]!"
                    >
                      {PAGE_SIZE_OPTIONS.map((size) => (
                        <option key={size} value={String(size)}>
                          {size}
                        </option>
                      ))}
                    </Select>

                    <Input
                      id="feedback-from-date"
                      label="From Date"
                      type="date"
                      value={fromDate}
                      onChange={(e) => {
                        markQueryChanged();
                        setFromDate(e.target.value);
                        setPage(1);
                      }}
                      className="rounded-[8px] text-base sm:text-[13.5px]!"
                    />

                    <Input
                      id="feedback-to-date"
                      label="To Date"
                      type="date"
                      value={toDate}
                      onChange={(e) => {
                        markQueryChanged();
                        setToDate(e.target.value);
                        setPage(1);
                      }}
                      className="rounded-[8px] text-base sm:text-[13.5px]!"
                    />
                  </div>
                )}

                {hasActiveFilters && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-hairline)] pt-2.5 text-xs text-[var(--text-secondary)]">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)] mr-0.5">
                      Active filters:
                    </span>
                    {appliedReference && (
                      <button
                        type="button"
                        onClick={() => {
                          markQueryChanged();
                          setReferenceInput("");
                          setAppliedReference("");
                          setPage(1);
                        }}
                        className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-[var(--staff-navy-border)] bg-[var(--staff-navy-tint)] px-2.5 py-0.5 font-mono font-medium text-[var(--staff-navy)] transition-colors hover:bg-[var(--bg-row-selected)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                      >
                        <span>Ref: {appliedReference}</span>
                        <span aria-hidden="true" className="text-[var(--staff-navy)]/70">&times;</span>
                      </button>
                    )}
                    {statusFilter && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange("")}
                        className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-[var(--staff-navy-border)] bg-[var(--staff-navy-tint)] px-2.5 py-0.5 font-medium text-[var(--staff-navy)] transition-colors hover:bg-[var(--bg-row-selected)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                      >
                        <span>Status: {FEEDBACK_STATUS_LABELS[statusFilter] || statusFilter}</span>
                        <span aria-hidden="true" className="text-[var(--staff-navy)]/70">&times;</span>
                      </button>
                    )}
                    {topicFilter && (
                      <button
                        type="button"
                        onClick={() => {
                          markQueryChanged();
                          setTopicFilter("");
                          setPage(1);
                        }}
                        className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-[var(--staff-navy-border)] bg-[var(--staff-navy-tint)] px-2.5 py-0.5 font-medium text-[var(--staff-navy)] transition-colors hover:bg-[var(--bg-row-selected)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                      >
                        <span>Topic: {topicFilter}</span>
                        <span aria-hidden="true" className="text-[var(--staff-navy)]/70">&times;</span>
                      </button>
                    )}
                    {kindFilter && (
                      <button
                        type="button"
                        onClick={() => {
                          markQueryChanged();
                          setKindFilter("");
                          setPage(1);
                        }}
                        className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-[var(--staff-navy-border)] bg-[var(--staff-navy-tint)] px-2.5 py-0.5 font-medium text-[var(--staff-navy)] transition-colors hover:bg-[var(--bg-row-selected)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                      >
                        <span>Type: {FEEDBACK_KIND_LABELS[kindFilter] || kindFilter}</span>
                        <span aria-hidden="true" className="text-[var(--staff-navy)]/70">&times;</span>
                      </button>
                    )}
                    {(fromDate || toDate) && (
                      <button
                        type="button"
                        onClick={() => {
                          markQueryChanged();
                          setFromDate("");
                          setToDate("");
                          setPage(1);
                        }}
                        className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-[var(--staff-navy-border)] bg-[var(--staff-navy-tint)] px-2.5 py-0.5 font-medium text-[var(--staff-navy)] tabular-nums transition-colors hover:bg-[var(--bg-row-selected)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                      >
                        <span>Dates: {fromDate || "Any"} &rarr; {toDate || "Any"}</span>
                        <span aria-hidden="true" className="text-[var(--staff-navy)]/70">&times;</span>
                      </button>
                    )}
                    {pageSize !== DEFAULT_PAGE_SIZE && (
                      <button
                        type="button"
                        onClick={() => {
                          markQueryChanged();
                          setPageSize(DEFAULT_PAGE_SIZE);
                          setPage(1);
                        }}
                        className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-[var(--staff-navy-border)] bg-[var(--staff-navy-tint)] px-2.5 py-0.5 font-medium text-[var(--staff-navy)] tabular-nums transition-colors hover:bg-[var(--bg-row-selected)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                      >
                        <span>Rows: {pageSize}</span>
                        <span aria-hidden="true" className="text-[var(--staff-navy)]/70">&times;</span>
                      </button>
                    )}
                  </div>
                )}
              </form>
            </div>

            {error && (
              <Alert
                tone="error"
                title="Unable to load feedback"
                action={
                  <Button variant="secondary" size="sm" onClick={handleRefresh}>
                    Retry
                  </Button>
                }
              >
                {error}
              </Alert>
            )}

            {/* Selectable D5 Feedback Editorial List */}
            {loading && items.length === 0 ? (
              <div
                className="overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-xs)]"
                aria-busy="true"
              >
                <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 px-4 py-2.5">
                  <p className="text-xs font-medium text-[var(--text-tertiary)]">
                    Loading feedback...
                  </p>
                </div>
                <div className="divide-y divide-[var(--border-hairline)]">
                  {[0, 1, 2].map((idx) => (
                    <div key={idx} className="space-y-2.5 px-4 py-4">
                      <div className="flex items-center justify-between gap-3">
                        <Skeleton className="h-4 w-44" />
                        <Skeleton className="h-5 w-20 rounded-full" />
                      </div>
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-3.5 w-3/5" />
                    </div>
                  ))}
                </div>
              </div>
            ) : !error && items.length === 0 ? (
              <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-xs)]">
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
              <div className="space-y-3">
                {loading && (
                  <p className="text-xs font-medium text-[var(--text-tertiary)]">
                    Updating feedback list...
                  </p>
                )}

                <div className="overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-xs)]">
                  {/* Subtle List Utility Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 px-4 py-2 text-[11px] font-medium text-[var(--text-tertiary)]">
                    <span className="tabular-nums">
                      Showing {rangeStart}&ndash;{rangeEnd} of {pagination.total}
                    </span>
                    <span className="hidden xl:inline">
                      Select an entry to inspect details
                    </span>
                  </div>

                  <div className="divide-y divide-[var(--border-hairline)]">
                    {items.map((item) => {
                      const isSelected = selectedId === item.id;
                      const locationParts = [
                        item.roomNumber ? `Room ${item.roomNumber}` : null,
                        item.block ? `${formatBlock(item.block)} Block` : null,
                      ].filter(Boolean);
                      const shortDate = formatShortLagosDate(item.createdAt);
                      const hasRating = item.rating !== null && item.rating !== undefined;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-selected={isSelected ? "true" : "false"}
                          aria-pressed={isSelected}
                          onClick={() => handleSelectRow(item.id)}
                          className={`group flex w-full flex-col border-l-[3px] px-4 py-3.5 text-left cursor-pointer transition-colors duration-150 sm:py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--border-focus)] ${
                            isSelected
                              ? "border-l-[var(--staff-navy)] bg-[var(--bg-row-selected)]"
                              : "border-l-transparent bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)]"
                          }`}
                        >
                          {/* Band 1: Reference, Category Metadata, Rating & Status */}
                          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="inline-flex items-center rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11.5px] font-semibold text-[var(--text-primary)] tabular-nums">
                                {item.reference}
                              </span>
                              <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                                {FEEDBACK_KIND_LABELS[item.kind] || item.kind}
                              </span>
                              <span aria-hidden="true" className="text-[var(--text-tertiary)]">&middot;</span>
                              <span className="text-[12px] text-[var(--text-secondary)] break-words">
                                {item.topic}
                              </span>
                              {shortDate && (
                                <>
                                  <span aria-hidden="true" className="text-[var(--text-tertiary)]">&middot;</span>
                                  <span className="text-[12px] text-[var(--text-tertiary)] tabular-nums">
                                    {shortDate}
                                  </span>
                                </>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              {hasRating && (
                                <span
                                  className="inline-flex items-center gap-1 rounded-full border border-[var(--staff-gold-border)] bg-[var(--staff-gold-tint)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--staff-gold-ink)] tabular-nums"
                                  title={`Rated ${item.rating} out of 5`}
                                >
                                  <span aria-hidden="true" className="text-[11px] leading-none">
                                    &#9733;
                                  </span>
                                  <span>{item.rating}/5</span>
                                </span>
                              )}
                              <FeedbackStatusBadge status={item.status} />
                            </div>
                          </div>

                          {/* Band 2: Primary Focus — Feedback Message */}
                          {item.message && (
                            <p className="mt-2 line-clamp-2 text-[13.5px] font-medium leading-[1.5] text-[var(--text-primary)] break-words sm:text-[14px]">
                              {truncateMessage(item.message)}
                            </p>
                          )}

                          {/* Band 3: Secondary Guest & Accommodation Metadata */}
                          <div className="mt-2 flex items-end justify-between gap-3">
                            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[var(--text-secondary)]">
                              <span
                                className={
                                  item.guestName
                                    ? "font-medium text-[var(--text-primary)] break-words"
                                    : "italic text-[var(--text-tertiary)]"
                                }
                              >
                                {item.guestName || "Anonymous guest"}
                              </span>
                              {locationParts.length > 0 && (
                                <>
                                  <span aria-hidden="true" className="text-[var(--text-tertiary)]">&middot;</span>
                                  <span className="text-[var(--text-tertiary)]">
                                    {locationParts.join(" · ")}
                                  </span>
                                </>
                              )}
                              {canViewContactInfo && item.email && (
                                <>
                                  <span aria-hidden="true" className="text-[var(--text-tertiary)]">&middot;</span>
                                  <span className="min-w-0 break-all text-[var(--text-secondary)] sm:break-words">
                                    {item.email}
                                  </span>
                                </>
                              )}
                              {canViewContactInfo && item.phone && (
                                <>
                                  <span aria-hidden="true" className="text-[var(--text-tertiary)]">&middot;</span>
                                  <span className="tabular-nums text-[var(--text-secondary)]">
                                    {item.phone}
                                  </span>
                                </>
                              )}
                            </div>

                            <span
                              aria-hidden="true"
                              className={`shrink-0 transition-transform duration-150 ${
                                isSelected
                                  ? "text-[var(--staff-navy)]"
                                  : "text-[var(--text-tertiary)] opacity-60 group-hover:translate-x-0.5 group-hover:text-[var(--staff-navy)] group-hover:opacity-100"
                              }`}
                            >
                              <ChevronRightIcon />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {pagination.total > 0 && (
                  <nav
                    aria-label="Feedback pagination"
                    className="flex flex-col gap-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3 shadow-[var(--shadow-xs)] sm:flex-row sm:items-center sm:justify-between"
                  >
                    <p className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
                      Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
                    </p>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={loading || pagination.page <= 1}
                        onClick={() => {
                          markQueryChanged();
                          setPage((p) => Math.max(1, p - 1));
                        }}
                        className="min-h-9 flex-1 sm:flex-initial"
                      >
                        Previous
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={loading || pagination.page >= pagination.totalPages}
                        onClick={() => {
                          markQueryChanged();
                          setPage((p) => p + 1);
                        }}
                        className="min-h-9 flex-1 sm:flex-initial"
                      >
                        Next
                      </Button>
                    </div>
                  </nav>
                )}
              </div>
            )}
          </div>
        )}

        {/* RIGHT PANE — Embedded FeedbackDetailWorkspace (or Compact Detail View) */}
        {showDetailPane && (
          <div className="min-w-0 space-y-3 xl:sticky xl:top-6 xl:self-start">
            {!isDesktop && (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleBackToList}
                className="min-h-9"
              >
                <ArrowLeftIcon />
                <span>Back to Feedback List</span>
              </Button>
            )}

            <div className="overflow-x-clip rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-xs)] xl:max-h-[calc(100vh-3rem)] xl:overflow-y-auto">
              {selectedId ? (
                <FeedbackDetailWorkspace
                  key={selectedId}
                  token={token}
                  user={user}
                  feedbackId={selectedId}
                  embedded
                  headerActions={detailHeaderActions}
                  onFeedbackUpdated={handleFeedbackUpdated}
                  onLogout={onLogout}
                />
              ) : (
                <div className="flex min-h-[220px] flex-col items-center justify-center px-6 py-12 text-center">
                  <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-tertiary)]">
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.6}
                      className="h-5 w-5"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M3.5 5.5A1.5 1.5 0 0 1 5 4h10a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 15 14H8.5l-3.5 2.75V14H5a1.5 1.5 0 0 1-1.5-1.5v-7Z"
                      />
                    </svg>
                  </div>
                  <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                    Select a feedback entry
                  </p>
                  <p className="mt-1.5 max-w-[260px] text-[13px] leading-relaxed text-[var(--text-secondary)]">
                    Choose a guest feedback row from the list to inspect details, manage status, or add internal staff notes.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
