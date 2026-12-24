import { StatusBadge } from "@shared/components/StatusBadge.jsx";
import { Badge, Button } from "@shared/components/ui/index.js";
import { formatDepartmentLabel } from "../../pages/StaffDashboardPage.jsx";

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

export function ComplaintDetailHeader({ complaint, userRole, onBack }) {
  const isFullReadRole = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
  const isEscalated = Boolean(
    isFullReadRole && complaint.escalationRequestedAt && !complaint.escalationAcknowledgedAt
  );
  const needsGuestUpdate = Boolean(isFullReadRole && complaint.awaitingGuestCommunication);
  const isAnonymised = Boolean(isFullReadRole && complaint.anonymisedAt);
  const categoryDisplay = complaint.categoryLabel || complaint.category || "";

  return (
    <div className="space-y-4">
      <div>
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
          &larr; Back to Complaints
        </Button>
      </div>

      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 shadow-[var(--shadow-xs)] sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-xs font-semibold tracking-tight tabular-nums text-[var(--text-primary)]">
                {complaint.reference}
              </span>
              <StatusBadge status={complaint.status} />
              {isEscalated && (
                <Badge tone="error" dot={false}>
                  Escalated
                </Badge>
              )}
              {needsGuestUpdate && (
                <Badge tone="amber" dot={false}>
                  Awaiting Guest Update
                </Badge>
              )}
              {isAnonymised && (
                <Badge tone="neutral" dot={false}>
                  Anonymised
                </Badge>
              )}
            </div>

            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] break-words sm:text-2xl">
              {complaint.subject}
            </h1>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
              {categoryDisplay && <span>{categoryDisplay}</span>}
              <span
                className={
                  categoryDisplay
                    ? "sm:before:content-['·'] sm:before:mr-3 sm:before:text-[var(--text-tertiary)]"
                    : undefined
                }
              >
                {complaint.departmentKey ? (
                  <>
                    Department:{" "}
                    <strong className="font-medium text-[var(--text-primary)]">
                      {formatDepartmentLabel(complaint.departmentKey)}
                    </strong>
                  </>
                ) : (
                  <strong className="font-medium text-[var(--text-primary)]">Unassigned</strong>
                )}
              </span>
              <span className="sm:before:content-['·'] sm:before:mr-3 sm:before:text-[var(--text-tertiary)]">
                Submitted{" "}
                <time
                  dateTime={complaint.createdAt || undefined}
                  className="font-medium text-[var(--text-primary)] tabular-nums"
                >
                  {formatDateTime(complaint.createdAt)}
                </time>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
