import { Alert } from "@shared/components/ui/index.js";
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

export function ComplaintOverviewCard({ complaint, userRole, hideHeading = false }) {
  const isFullReadRole = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
  const isAnonymised = Boolean(isFullReadRole && complaint.anonymisedAt);
  const categoryDisplay = complaint.categoryLabel || complaint.category || "";
  const suiteLabel = !isAnonymised && complaint.roomNumber ? `Room ${complaint.roomNumber}` : "";

  return (
    <div className="space-y-4">
      {!hideHeading && (
        <header className="space-y-1.5">
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] break-words sm:text-[22px]">
            {complaint.subject}
          </h1>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-[var(--text-tertiary)]">
            <span>
              Submitted{" "}
              <time
                dateTime={complaint.createdAt || undefined}
                className="font-medium text-[var(--text-secondary)] tabular-nums"
              >
                {formatDateTime(complaint.createdAt)}
              </time>
            </span>

            {categoryDisplay && (
              <span className="sm:before:content-['·'] sm:before:mr-3 sm:before:text-[var(--text-tertiary)]">
                {categoryDisplay}
              </span>
            )}

            <span className="sm:before:content-['·'] sm:before:mr-3 sm:before:text-[var(--text-tertiary)]">
              {complaint.departmentKey ? (
                <>
                  Department:{" "}
                  <strong className="font-medium text-[var(--text-secondary)]">
                    {formatDepartmentLabel(complaint.departmentKey)}
                  </strong>
                </>
              ) : (
                <strong className="font-medium text-[var(--text-secondary)]">Unassigned</strong>
              )}
            </span>

            {suiteLabel && (
              <span className="sm:before:content-['·'] sm:before:mr-3 sm:before:text-[var(--text-tertiary)]">
                {suiteLabel}
              </span>
            )}
          </div>
        </header>
      )}

      {isAnonymised && (
        <Alert tone="info" title="Guest identity anonymised">
          Personal details were permanently anonymised on {formatDateTime(complaint.anonymisedAt)}.
          Complaint narrative and operational records are preserved.
        </Alert>
      )}

      <section aria-label="Complaint Description" className="space-y-1.5">
        <h2 className="sr-only">Complaint Description</h2>
        <p className="text-[14.5px] leading-[1.65] text-[var(--text-primary)] whitespace-pre-wrap break-words">
          {complaint.description}
        </p>
      </section>

      {complaint.resolutionSummary && (
        <div className="space-y-1.5 pt-1">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--semantic-success-text)]">
            Approved Resolution Summary
          </h3>
          <div className="rounded-[10px] border border-[var(--semantic-success-border)] bg-[var(--semantic-success-bg)]/60 px-4 py-3 text-[13.5px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-words">
            {complaint.resolutionSummary}
          </div>
        </div>
      )}

      {isFullReadRole && complaint.rejectionReason && (
        <Alert tone="error" title="Internal Rejection Reason (Never Shown to Guests)">
          {complaint.rejectionReason}
        </Alert>
      )}
    </div>
  );
}
