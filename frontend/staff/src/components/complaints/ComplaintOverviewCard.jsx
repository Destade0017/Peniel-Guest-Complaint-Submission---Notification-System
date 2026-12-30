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

function getResolutionSummaryMeta(complaint) {
  const summary = complaint?.resolutionSummary;
  if (typeof summary !== "string" || !summary.trim()) {
    return null;
  }

  if (complaint.status === "RESOLUTION_SUBMITTED") {
    return {
      heading: "Proposed Resolution",
      headingClass: "text-[var(--semantic-warning-text)]",
      boxClass:
        "border-[var(--semantic-warning-border)] border-l-[3px] border-l-[var(--semantic-warning-solid)] bg-[var(--semantic-warning-bg)]/55",
    };
  }

  const hasApprovedResolution =
    complaint.status === "CLOSED" ||
    complaint.status === "RESOLVED" ||
    (Array.isArray(complaint.resolutions) &&
      complaint.resolutions.some((r) => r.status === "APPROVED"));

  if (hasApprovedResolution) {
    return {
      heading: "Approved Resolution Summary",
      headingClass: "text-[var(--semantic-success-text)]",
      boxClass:
        "border-[var(--semantic-success-border)] border-l-[3px] border-l-[var(--semantic-success-solid)] bg-[var(--semantic-success-bg)]/60",
    };
  }

  return {
    heading: "Resolution Summary",
    headingClass: "text-[var(--text-tertiary)]",
    boxClass:
      "border-[var(--border-hairline)] border-l-[3px] border-l-[var(--border-strong)] bg-[var(--bg-subtle)]/70",
  };
}

export function ComplaintOverviewCard({ complaint, userRole, hideHeading = false }) {
  const isFullReadRole = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
  const isAnonymised = Boolean(isFullReadRole && complaint.anonymisedAt);
  const categoryDisplay = complaint.categoryLabel || complaint.category || "";
  const suiteLabel = !isAnonymised && complaint.roomNumber ? `Room ${complaint.roomNumber}` : "";
  const resolutionMeta = getResolutionSummaryMeta(complaint);

  return (
    <div className="space-y-4 sm:space-y-5">
      {!hideHeading && (
        <header className="space-y-1.5">
          <h1 className="text-[18px] font-semibold leading-snug tracking-[-0.02em] text-[var(--text-primary)] break-words sm:text-[21px] sm:leading-[1.3]">
            {complaint.subject}
          </h1>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-[var(--text-tertiary)]">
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

      <section
        aria-label="Complaint Description"
        className={
          hideHeading
            ? "space-y-1.5"
            : "space-y-1.5 border-t border-[var(--border-hairline)]/70 pt-3.5"
        }
      >
        <h2 className="sr-only">Complaint Description</h2>
        <p className="max-w-[70ch] text-[13.5px] leading-[1.6] text-[var(--text-primary)] whitespace-pre-wrap break-words sm:text-[14.5px] sm:leading-[1.65]">
          {complaint.description}
        </p>
      </section>

      {resolutionMeta && (
        <div className="space-y-1.5 pt-1">
          <h3 className={`text-[11px] font-semibold uppercase tracking-[0.08em] ${resolutionMeta.headingClass}`}>
            {resolutionMeta.heading}
          </h3>
          <div className={`rounded-[10px] border px-3.5 py-3 text-[13px] leading-[1.55] text-[var(--text-primary)] whitespace-pre-wrap break-words sm:px-4 sm:py-3.5 sm:text-[13.5px] sm:leading-relaxed ${resolutionMeta.boxClass}`}>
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
