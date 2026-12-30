import { StatusBadge } from "@shared/components/StatusBadge.jsx";
import { Badge, Button } from "@shared/components/ui/index.js";
import { formatDepartmentLabel } from "../../pages/StaffDashboardPage.jsx";

function PanelRightIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      className="h-4 w-4 shrink-0"
    >
      <rect x="2.75" y="3.5" width="14.5" height="13" rx="2" />
      <path d="M12.25 3.5v13" />
    </svg>
  );
}

function ChevronLeftIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      className="h-4 w-4 shrink-0"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M12.25 4.75 7 10l5.25 5.25" />
    </svg>
  );
}

export function ComplaintDetailHeader({
  complaint,
  userRole,
  onBack,
  viewportMode = "desktop",
  inspectorOpen = false,
  onOpenInspector,
}) {
  const isFullReadRole = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
  const needsGuestUpdate = Boolean(isFullReadRole && complaint.awaitingGuestCommunication);
  const isAnonymised = Boolean(isFullReadRole && complaint.anonymisedAt);
  const categoryDisplay = complaint.categoryLabel || complaint.category || "—";
  const guestDisplay = isAnonymised ? "Anonymised Guest" : complaint.guestName || "—";
  const suitePart = !isAnonymised && complaint.roomNumber ? `Room ${complaint.roomNumber}` : "";

  if (viewportMode === "mobile") {
    return (
      <div className="sticky top-14 z-10 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to Complaints"
              className="inline-flex min-h-8 shrink-0 items-center gap-0.5 rounded-[8px] px-1 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted-surface)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <ChevronLeftIcon />
              <span>Cases</span>
            </button>

            <span aria-hidden="true" className="text-[var(--border-strong)]">
              /
            </span>

            <span className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[12px] font-semibold tracking-tight text-[var(--text-primary)] tabular-nums whitespace-nowrap">
              {complaint.reference}
            </span>
          </div>

          <div className="shrink-0">
            <StatusBadge status={complaint.status} />
          </div>
        </div>

        {(needsGuestUpdate || isAnonymised) && (
          <div className="flex flex-wrap items-center gap-1.5">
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
        )}
      </div>
    );
  }

  return (
    <div className="sticky top-14 z-10 bg-[var(--bg-elevated)]">
      {/* Desktop D4 / Tablet D6 Sticky Header Bar */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-4 py-2.5 sm:px-6">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Complaints"
            className="inline-flex shrink-0 items-center gap-1 rounded-[6px] px-1 py-0.5 text-[13px] font-medium text-[var(--text-tertiary)] hover:bg-[var(--bg-muted-surface)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <span aria-hidden="true">&larr;</span>
            <span>Complaints</span>
          </button>

          <span aria-hidden="true" className="text-[var(--border-strong)]">
            /
          </span>

          <span className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[12.5px] font-semibold tracking-tight tabular-nums text-[var(--text-primary)]">
            {complaint.reference}
          </span>

          <StatusBadge status={complaint.status} />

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

        {viewportMode === "tablet" && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-expanded={inspectorOpen}
            onClick={onOpenInspector}
            className="shrink-0"
          >
            <PanelRightIcon />
            <span>Case Details</span>
          </Button>
        )}
      </div>

      {/* Tablet D6 Compact Context Strip */}
      {viewportMode === "tablet" && (
        <div className="grid grid-cols-3 divide-x divide-[var(--border-hairline)] border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55">
          <div className="min-w-0 px-4 py-2.5 sm:px-5">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">
              Guest &amp; Suite
            </p>
            <p className="mt-0.5 truncate text-[13px] font-medium text-[var(--text-primary)]">
              {guestDisplay}
              {suitePart ? ` · ${suitePart}` : ""}
            </p>
          </div>
          <div className="min-w-0 px-4 py-2.5 sm:px-5">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">
              Department
            </p>
            <p className="mt-0.5 truncate text-[13px] font-medium text-[var(--text-primary)]">
              {formatDepartmentLabel(complaint.departmentKey)}
            </p>
          </div>
          <div className="min-w-0 px-4 py-2.5 sm:px-5">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">
              Category
            </p>
            <p className="mt-0.5 truncate text-[13px] font-medium text-[var(--text-primary)]">
              {categoryDisplay}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
