import { StatusBadge } from "@shared/components/StatusBadge.jsx";
import { Badge, Button } from "@shared/components/ui/index.js";
import { formatDepartmentLabel } from "../../pages/StaffDashboardPage.jsx";

export function ComplaintDetailHeader({ complaint, userRole, onBack }) {
  const isFullReadRole = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
  const isEscalated = Boolean(
    isFullReadRole && complaint.escalationRequestedAt && !complaint.escalationAcknowledgedAt
  );
  const needsGuestUpdate = Boolean(isFullReadRole && complaint.awaitingGuestCommunication);
  const isAnonymised = Boolean(isFullReadRole && complaint.anonymisedAt);

  return (
    <div className="space-y-4">
      <div>
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
          &larr; Back to Complaints
        </Button>
      </div>

      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-[var(--shadow-xs)] sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-xs font-semibold tracking-tight text-[var(--text-primary)]">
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

            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-2xl">
              {complaint.subject}
            </h1>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
              {complaint.categoryLabel && <span>{complaint.categoryLabel}</span>}
              {complaint.categoryLabel && <span aria-hidden="true">&middot;</span>}
              <span>
                Department:{" "}
                <strong className="font-medium text-[var(--text-primary)]">
                  {formatDepartmentLabel(complaint.departmentKey)}
                </strong>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
