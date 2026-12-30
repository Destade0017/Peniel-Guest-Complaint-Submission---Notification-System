import { useEffect, useRef, useState } from "react";
import { ApiError, fetchStaffComplaints } from "../api/staffComplaints.js";
import { fetchStaffFeedback } from "../api/staffFeedback.js";
import { StatusBadge } from "@shared/components/StatusBadge.jsx";
import {
  Alert,
  Button,
  EmptyState,
  Skeleton,
} from "@shared/components/ui/index.js";
import { formatDepartmentLabel } from "./StaffDashboardPage.jsx";

const ROLE_LABELS = Object.freeze({
  MANAGEMENT: "Management",
  FRONT_DESK: "Front Desk",
  DEPARTMENT: "Department",
});

const BLOCK_LABELS = Object.freeze({
  ELIM: "Elim",
  BETHANY: "Bethany",
  EBENEZER: "Ebenezer",
});

const FEEDBACK_TOPIC_LABELS = Object.freeze({
  CLEANLINESS: "Cleanliness",
  SERVICE: "Service",
  COMFORT: "Comfort",
  FACILITIES: "Facilities",
  CHECK_IN: "Check-In",
  COMMUNICATION: "Communication",
  FOOD_BEVERAGE: "Food & Beverage",
  OTHER: "General",
});

const OPEN_STATUSES = new Set([
  "SUBMITTED",
  "ASSIGNED",
  "IN_PROGRESS",
  "RESOLUTION_SUBMITTED",
]);

const STATUS_ATTENTION_RANK = Object.freeze({
  SUBMITTED: 1,
  RESOLUTION_SUBMITTED: 2,
  ASSIGNED: 3,
  IN_PROGRESS: 4,
});

function formatBlockLabel(block) {
  if (!block) return "";
  return BLOCK_LABELS[block] || block;
}

function formatSuiteLabel(roomNumber, block) {
  const parts = [];
  if (roomNumber) parts.push(`Room ${roomNumber}`);
  const blockLabel = formatBlockLabel(block);
  if (blockLabel) parts.push(blockLabel);
  return parts.join(" · ");
}

function formatShortDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatShortTimestamp(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const datePart = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const timePart = d.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${datePart}, ${timePart}`;
}

function formatFeedbackTopic(topic) {
  if (!topic) return "Guest Feedback";
  return FEEDBACK_TOPIC_LABELS[topic] || topic.replace(/_/g, " ");
}

function safeFeedbackPayload(payload) {
  if (!payload || typeof payload !== "object") {
    return { items: [], total: null };
  }
  const items = Array.isArray(payload.items) ? payload.items : [];
  const rawTotal = payload.pagination?.total;
  const total = Number.isFinite(Number(rawTotal)) ? Number(rawTotal) : null;
  return { items, total };
}

function parseTimestamp(iso) {
  if (!iso) return 0;
  const value = new Date(iso).getTime();
  return Number.isNaN(value) ? 0 : value;
}

function isImmediateAttentionStatus(status, isManagementOrFrontDesk) {
  if (isManagementOrFrontDesk) {
    return status === "SUBMITTED" || status === "RESOLUTION_SUBMITTED";
  }
  return status === "ASSIGNED";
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

export function StaffOverviewPage({
  token,
  user,
  onSelectComplaint,
  onSelectFeedback,
  onNavigateComplaints,
  onNavigateFeedback,
  onLogout,
}) {
  const isManagementOrFrontDesk =
    user?.role === "MANAGEMENT" || user?.role === "FRONT_DESK";
  const departmentLabel =
    user?.role === "DEPARTMENT" && user?.departmentKey
      ? formatDepartmentLabel(user.departmentKey)
      : "";

  const [complaints, setComplaints] = useState([]);
  const [totalComplaints, setTotalComplaints] = useState(0);
  const [statusTotals, setStatusTotals] = useState({
    submitted: null,
    resolutionSubmitted: null,
    assigned: null,
    inProgress: null,
  });
  const [newFeedbackTotal, setNewFeedbackTotal] = useState(null);
  const [feedbackItems, setFeedbackItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  const activeRequestIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const reqId = activeRequestIdRef.current + 1;
    activeRequestIdRef.current = reqId;
    setLoading(true);
    setError("");

    const primaryComplaintsPromise = fetchStaffComplaints(token, {
      page: 1,
      pageSize: 20,
    });

    const feedbackPromise = fetchStaffFeedback(token, {
      status: "NEW",
      page: 1,
      pageSize: 5,
    });

    const statusPromises = isManagementOrFrontDesk
      ? [
          fetchStaffComplaints(token, { status: "SUBMITTED", page: 1, pageSize: 1 }),
          fetchStaffComplaints(token, { status: "RESOLUTION_SUBMITTED", page: 1, pageSize: 1 }),
        ]
      : [
          fetchStaffComplaints(token, { status: "ASSIGNED", page: 1, pageSize: 1 }),
          fetchStaffComplaints(token, { status: "IN_PROGRESS", page: 1, pageSize: 1 }),
        ];

    Promise.allSettled([
      primaryComplaintsPromise,
      feedbackPromise,
      ...statusPromises,
    ])
      .then((results) => {
        if (cancelled || activeRequestIdRef.current !== reqId) return;

        const [primaryResult, feedbackResult, ...statusResults] = results;

        if (primaryResult.status === "rejected") {
          const err = primaryResult.reason;
          if (err instanceof ApiError && err.status === 401) {
            onLogout?.("Your session has expired. Please sign in again.");
            return;
          }
          setError(err?.message || "Failed to load operations overview. Please try again.");
          return;
        }

        const primaryData = primaryResult.value;
        setComplaints(Array.isArray(primaryData?.items) ? primaryData.items : []);
        setTotalComplaints(
          Number.isFinite(Number(primaryData?.pagination?.total))
            ? Number(primaryData.pagination.total)
            : 0
        );

        if (feedbackResult.status === "fulfilled") {
          const parsedFeedback = safeFeedbackPayload(feedbackResult.value);
          setFeedbackItems(parsedFeedback.items);
          setNewFeedbackTotal(parsedFeedback.total);
        } else {
          setFeedbackItems([]);
          setNewFeedbackTotal(null);
        }

        if (isManagementOrFrontDesk) {
          const [submittedRes, resolutionSubmittedRes] = statusResults;
          const submittedTotal =
            submittedRes?.status === "fulfilled" &&
            Number.isFinite(Number(submittedRes.value?.pagination?.total))
              ? Number(submittedRes.value.pagination.total)
              : null;
          const resolutionSubmittedTotal =
            resolutionSubmittedRes?.status === "fulfilled" &&
            Number.isFinite(Number(resolutionSubmittedRes.value?.pagination?.total))
              ? Number(resolutionSubmittedRes.value.pagination.total)
              : null;
          setStatusTotals({
            submitted: submittedTotal,
            resolutionSubmitted: resolutionSubmittedTotal,
            assigned: null,
            inProgress: null,
          });
        } else {
          const [assignedRes, inProgressRes] = statusResults;
          setStatusTotals({
            submitted: null,
            resolutionSubmitted: null,
            assigned:
              assignedRes?.status === "fulfilled" &&
              Number.isFinite(Number(assignedRes.value?.pagination?.total))
                ? Number(assignedRes.value.pagination.total)
                : null,
            inProgress:
              inProgressRes?.status === "fulfilled" &&
              Number.isFinite(Number(inProgressRes.value?.pagination?.total))
                ? Number(inProgressRes.value.pagination.total)
                : null,
          });
        }
      })
      .finally(() => {
        if (!cancelled && activeRequestIdRef.current === reqId) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token, isManagementOrFrontDesk, reloadNonce, onLogout]);

  const roleContextText =
    user?.role === "DEPARTMENT" && departmentLabel
      ? `Department · ${departmentLabel}`
      : ROLE_LABELS[user?.role] || user?.role || "Staff";

  const isMultiPage = totalComplaints > 20;

  const pendingReviewOnPageCount = complaints.filter(
    (c) => c.status === "RESOLUTION_SUBMITTED"
  ).length;
  const pendingReviewCount =
    statusTotals.resolutionSubmitted !== null
      ? statusTotals.resolutionSubmitted
      : pendingReviewOnPageCount;
  const submittedOnPageCount = complaints.filter((c) => c.status === "SUBMITTED").length;
  const assignedOnPageCount = complaints.filter((c) => c.status === "ASSIGNED").length;
  const inProgressOnPageCount = complaints.filter((c) => c.status === "IN_PROGRESS").length;

  const kpiCards = isManagementOrFrontDesk
    ? [
        {
          label: "Total Complaints",
          value: totalComplaints,
          caption: "All recorded cases",
          valueClass: "text-[var(--text-primary)]",
          topAccentClass:
            "before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-[var(--staff-navy)]",
        },
        {
          label: "Pending Review",
          value: pendingReviewCount,
          caption:
            statusTotals.resolutionSubmitted !== null
              ? "Resolution submitted"
              : isMultiPage
                ? "Resolution submitted (latest 20)"
                : "Resolution submitted",
          valueClass:
            pendingReviewCount > 0
              ? "text-[var(--staff-gold-ink)]"
              : "text-[var(--text-primary)]",
          topAccentClass:
            pendingReviewCount > 0
              ? "before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-[var(--staff-gold)]"
              : "",
        },
        {
          label: "Awaiting Triage",
          value: statusTotals.submitted !== null ? statusTotals.submitted : submittedOnPageCount,
          caption:
            statusTotals.submitted !== null
              ? "Submitted status"
              : isMultiPage
                ? "Submitted (latest 20)"
                : "Submitted status",
          valueClass: "text-[var(--text-primary)]",
          topAccentClass: "",
        },
        {
          label: "New Feedback",
          value: newFeedbackTotal !== null ? newFeedbackTotal : "—",
          caption: newFeedbackTotal !== null ? "Awaiting review" : "Unavailable",
          valueClass: "text-[var(--text-primary)]",
          topAccentClass: "",
        },
      ]
    : [
        {
          label: "Assigned Complaints",
          value: totalComplaints,
          caption: departmentLabel || "Assigned scope",
          valueClass: "text-[var(--text-primary)]",
          topAccentClass:
            "before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-[var(--staff-navy)]",
        },
        {
          label: "Awaiting Start",
          value: statusTotals.assigned !== null ? statusTotals.assigned : assignedOnPageCount,
          caption:
            statusTotals.assigned !== null
              ? "Ready to begin"
              : isMultiPage
                ? "Assigned (latest 20)"
                : "Ready to begin",
          valueClass: "text-[var(--text-primary)]",
          topAccentClass: "",
        },
        {
          label: "In Progress",
          value:
            statusTotals.inProgress !== null ? statusTotals.inProgress : inProgressOnPageCount,
          caption:
            statusTotals.inProgress !== null
              ? "Active work"
              : isMultiPage
                ? "In progress (latest 20)"
                : "Active work",
          valueClass: "text-[var(--text-primary)]",
          topAccentClass: "",
        },
        {
          label: "New Feedback",
          value: newFeedbackTotal !== null ? newFeedbackTotal : "—",
          caption: newFeedbackTotal !== null ? "Guest feedback" : "Unavailable",
          valueClass: "text-[var(--text-primary)]",
          topAccentClass: "",
        },
      ];

  const attentionItems = [...complaints]
    .filter((c) => OPEN_STATUSES.has(c.status))
    .sort((a, b) => {
      const rankA = STATUS_ATTENTION_RANK[a.status] ?? 9;
      const rankB = STATUS_ATTENTION_RANK[b.status] ?? 9;
      if (rankA !== rankB) return rankA - rankB;
      return parseTimestamp(b.updatedAt || b.createdAt) - parseTimestamp(a.updatedAt || a.createdAt);
    })
    .slice(0, 6);

  const recentRecords = [
    ...complaints.slice(0, 5).map((c) => ({
      kind: "complaint",
      id: c.id,
      timestamp: c.updatedAt || c.createdAt,
      primary: c.reference,
      secondary: c.subject || formatDepartmentLabel(c.departmentKey),
      meta: formatSuiteLabel(c.roomNumber, c.block),
      onOpen: () => onSelectComplaint?.(c.id),
    })),
    ...feedbackItems.slice(0, 5).map((fb) => ({
      kind: "feedback",
      id: fb.id,
      timestamp: fb.updatedAt || fb.createdAt,
      primary: "Guest Feedback",
      secondary: `${formatFeedbackTopic(fb.topic)}${fb.roomNumber ? ` · Room ${fb.roomNumber}` : ""}`,
      meta: fb.reference || "",
      onOpen: () => (onSelectFeedback ? onSelectFeedback(fb.id) : onNavigateFeedback?.()),
    })),
  ]
    .sort((a, b) => parseTimestamp(b.timestamp) - parseTimestamp(a.timestamp))
    .slice(0, 5);

  return (
    <section aria-labelledby="operations-overview-heading" className="space-y-4 sm:space-y-6">
      {/* Header Row (D2) */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2.5">
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 min-w-0">
          <h1
            id="operations-overview-heading"
            className="text-[20px] font-semibold leading-tight tracking-[-0.025em] text-[var(--text-primary)] sm:text-[24px]"
          >
            Operations Overview
          </h1>
          <span className="inline-flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-muted-surface)] px-3 py-1 text-[12px] font-medium text-[var(--text-secondary)] whitespace-nowrap">
            {roleContextText}
          </span>
        </div>

        <button
          type="button"
          onClick={onNavigateComplaints}
          className="inline-flex min-h-9 items-center gap-1.5 self-start rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[12.5px] font-semibold text-[var(--staff-navy)] hover:bg-[var(--bg-subtle)] hover:text-[var(--staff-navy-hover)] cursor-pointer sm:self-auto sm:min-h-8 sm:border-transparent sm:bg-transparent sm:px-2 sm:py-1 sm:text-[13px] sm:hover:bg-[var(--bg-muted-surface)] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <span>View All Complaints</span>
          <span aria-hidden="true">&rarr;</span>
        </button>
      </div>

      {error && (
        <Alert
          tone="error"
          title="Unable to load operations overview"
          action={
            <Button
              variant="secondary"
              size="sm"
              disabled={loading}
              onClick={() => setReloadNonce((n) => n + 1)}
            >
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      {/* 4-Column Connected Segmented KPI Strip (D2) */}
      {!error && (
        <div
          role="region"
          aria-label="Operations overview metrics"
          className="grid grid-cols-2 overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] lg:grid-cols-4"
        >
          {loading
            ? Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  aria-hidden="true"
                  className={[
                    "relative flex flex-col justify-between px-3.5 py-3.5 min-[380px]:px-4 min-[380px]:py-4 sm:px-5 sm:py-5 border-[var(--border-hairline)]",
                    idx === 0
                      ? "before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-[var(--staff-navy)]"
                      : "",
                    idx < 2 ? "border-b lg:border-b-0" : "",
                    idx % 2 === 0 ? "border-r" : "",
                    idx < 3 ? "lg:border-r" : "lg:border-r-0",
                  ].join(" ")}
                >
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="mt-2.5 h-8 w-14" />
                  <Skeleton className="mt-2 h-3 w-28" />
                </div>
              ))
            : kpiCards.map((card, idx) => (
                <div
                  key={card.label}
                  className={[
                    "relative flex min-w-0 flex-col justify-between px-3.5 py-3.5 min-[380px]:px-4 min-[380px]:py-4 sm:px-5 sm:py-5 border-[var(--border-hairline)]",
                    card.topAccentClass,
                    idx < 2 ? "border-b lg:border-b-0" : "",
                    idx % 2 === 0 ? "border-r" : "",
                    idx < 3 ? "lg:border-r" : "lg:border-r-0",
                  ].join(" ")}
                >
                  <div>
                    <p className="text-[11px] font-semibold uppercase leading-snug tracking-[0.06em] text-[var(--text-tertiary)] break-words">
                      {card.label}
                    </p>
                    <p
                      className={`mt-1.5 text-[24px] font-semibold leading-none tracking-[-0.03em] tabular-nums sm:mt-2 sm:text-[30px] ${card.valueClass}`}
                    >
                      {card.value}
                    </p>
                  </div>
                  <p className="mt-2 text-[11.5px] leading-snug text-[var(--text-secondary)] break-words min-[380px]:text-[12px]">
                    {card.caption}
                  </p>
                </div>
              ))}
        </div>
      )}

      {/* Lower 2-Column Workspace: Needs Attention + Recent Records (D2) */}
      {!error && (
        <div className="grid grid-cols-1 items-start gap-4 sm:gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
          {/* Left: Needs Attention */}
          <div className="overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
            <div className="flex flex-col items-start gap-2 border-b border-[var(--border-hairline)] px-4 py-3.5 min-[380px]:flex-row min-[380px]:items-center min-[380px]:justify-between min-[380px]:gap-3 sm:px-5">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                  Needs Attention
                </h2>
                {!loading && (
                  <span className="text-[13px] font-medium text-[var(--text-tertiary)] tabular-nums">
                    ({attentionItems.length})
                  </span>
                )}
              </div>
              <span className="inline-flex shrink-0 items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--text-secondary)] whitespace-nowrap">
                {isMultiPage ? "Latest 20 cases" : "Open queue"}
              </span>
            </div>

            {loading ? (
              <div className="divide-y divide-[var(--border-hairline)] p-4 sm:p-5 space-y-3" aria-busy="true">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="pt-3 first:pt-0 space-y-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                ))}
              </div>
            ) : attentionItems.length === 0 ? (
              <EmptyState
                title="No open complaints needing attention"
                description={
                  user?.role === "DEPARTMENT"
                    ? "There are currently no open complaints assigned to your department."
                    : "All currently loaded complaints are closed or rejected."
                }
                action={
                  <Button variant="secondary" size="sm" onClick={onNavigateComplaints}>
                    View All Complaints
                  </Button>
                }
              />
            ) : (
              <>
                {/* Desktop & Tablet compact table */}
                <div className="hidden md:block">
                  <table className="w-full table-fixed border-collapse text-left">
                    <caption className="sr-only">Complaints needing attention</caption>
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                        <th scope="col" className="w-[27%] px-4 py-2.5 lg:px-5 whitespace-nowrap">
                          Ref / Suite
                        </th>
                        <th scope="col" className="w-[37%] px-2.5 py-2.5">
                          Summary / Dept
                        </th>
                        <th scope="col" className="w-[22%] px-2.5 py-2.5 whitespace-nowrap">
                          Status
                        </th>
                        <th scope="col" className="w-[14%] px-4 py-2.5 lg:px-5 text-right whitespace-nowrap">
                          Updated
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
                      {attentionItems.map((c) => {
                        const suiteText = formatSuiteLabel(c.roomNumber, c.block);
                        const isImmediate = isImmediateAttentionStatus(
                          c.status,
                          isManagementOrFrontDesk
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
                              className={`px-4 py-3.5 lg:px-5 align-top min-w-0 border-l-[2.5px] ${
                                isImmediate
                                  ? "border-l-[var(--staff-gold)]"
                                  : "border-l-transparent"
                              }`}
                            >
                              <span className="inline-block rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[12px] font-semibold text-[var(--text-primary)] tabular-nums whitespace-nowrap">
                                {c.reference}
                              </span>
                              <p className="mt-1 truncate text-[12px] text-[var(--text-tertiary)]">
                                {suiteText || (c.anonymisedAt ? "Anonymised Guest" : c.guestName || "—")}
                              </p>
                            </td>
                            <td className="px-2.5 py-3.5 align-top min-w-0">
                              <p className="line-clamp-2 font-medium leading-snug text-[var(--text-primary)] group-hover:text-[var(--staff-navy)] transition-colors">
                                {c.subject}
                              </p>
                              <p className="mt-0.5 truncate text-[12px] text-[var(--text-tertiary)]">
                                {formatDepartmentLabel(c.departmentKey)}
                              </p>
                            </td>
                            <td className="px-2.5 py-3.5 align-top whitespace-nowrap">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <StatusBadge status={c.status} />
                              </div>
                            </td>
                            <td
                              className="px-4 py-3.5 lg:px-5 align-top text-right whitespace-nowrap text-[12px] text-[var(--text-tertiary)] tabular-nums"
                              title={formatShortTimestamp(c.updatedAt || c.createdAt)}
                            >
                              <span className="inline-flex items-center justify-end gap-1">
                                <span>{formatShortDate(c.updatedAt || c.createdAt)}</span>
                                <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)] opacity-55 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--staff-navy)] group-hover:opacity-100" />
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile compact rows */}
                <div className="divide-y divide-[var(--border-hairline)] md:hidden">
                  {attentionItems.map((c) => {
                    const suiteText = formatSuiteLabel(c.roomNumber, c.block);
                    const isImmediate = isImmediateAttentionStatus(
                      c.status,
                      isManagementOrFrontDesk
                    );

                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onSelectComplaint?.(c.id)}
                        className={`group block w-full border-l-[3px] px-3.5 py-3.5 text-left transition-colors hover:bg-[var(--bg-row-selected)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] cursor-pointer ${
                          isImmediate
                            ? "border-l-[var(--staff-gold)]"
                            : "border-l-transparent"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                          <span className="rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[12px] font-semibold text-[var(--text-primary)] tabular-nums whitespace-nowrap">
                            {c.reference}
                          </span>
                          <StatusBadge status={c.status} />
                        </div>
                        <p className="mt-1.5 text-[13.5px] font-medium leading-snug text-[var(--text-primary)] break-words">
                          {c.subject}
                        </p>
                        <div className="mt-2 flex items-center justify-between gap-2 text-[12px] text-[var(--text-tertiary)]">
                          <span className="min-w-0 truncate">
                            {[suiteText, formatDepartmentLabel(c.departmentKey)]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1 tabular-nums">
                            <span>{formatShortTimestamp(c.updatedAt || c.createdAt)}</span>
                            <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)] opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--staff-navy)] group-hover:opacity-100" />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Right: Recent Records (honest non-fabricated replacement for Recent Shift Activity) */}
          <aside
            aria-labelledby="recent-records-heading"
            className="overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
          >
            <div className="border-b border-[var(--border-hairline)] px-4 py-3.5 sm:px-5">
              <h2
                id="recent-records-heading"
                className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]"
              >
                Recent Records
              </h2>
              <p className="mt-0.5 text-[12px] text-[var(--text-tertiary)]">
                Latest complaints &amp; guest feedback
              </p>
            </div>

            {loading ? (
              <div className="space-y-4 p-4 sm:p-5" aria-busy="true">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="flex items-start gap-3">
                    <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-3/4" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : recentRecords.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <p className="text-[13px] font-medium text-[var(--text-secondary)]">
                  No recent records available
                </p>
                <p className="mt-1 text-[12px] text-[var(--text-tertiary)]">
                  Newly recorded complaints and feedback will appear here.
                </p>
              </div>
            ) : (
              <ol className="relative divide-y divide-[var(--border-hairline)]/70">
                {recentRecords.map((item) => {
                  const isFeedback = item.kind === "feedback";
                  return (
                    <li key={`${item.kind}-${item.id}`}>
                      <button
                        type="button"
                        onClick={item.onOpen}
                        className="group flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-subtle)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] sm:px-4.5"
                      >
                        <span
                          aria-hidden="true"
                          className={[
                            "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                            isFeedback
                              ? "border border-[var(--staff-gold-border)] bg-[var(--staff-gold-tint)] text-[var(--staff-gold-ink)]"
                              : "border border-[var(--staff-navy-border)] bg-[var(--staff-navy-tint)] text-[var(--staff-navy)]",
                          ].join(" ")}
                        >
                          {isFeedback ? "GF" : "CM"}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] leading-snug text-[var(--text-primary)] break-words">
                            <span className="font-semibold">
                              {item.primary}
                            </span>{" "}
                            <span className="text-[var(--text-secondary)]">
                              {item.secondary}
                            </span>
                          </p>
                          <p className="mt-1 text-[11.5px] text-[var(--text-tertiary)] tabular-nums">
                            {formatShortTimestamp(item.timestamp)}
                            {item.meta ? ` · ${item.meta}` : ""}
                          </p>
                        </div>
                        <ChevronRightIcon className="mt-2 h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)] opacity-50 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--staff-navy)] group-hover:opacity-100" />
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
