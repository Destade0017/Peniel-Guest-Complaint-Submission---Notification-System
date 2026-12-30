import { StatusBadge } from "@shared/components/StatusBadge.jsx";
import { formatDepartmentLabel } from "../../pages/StaffDashboardPage.jsx";

const BLOCK_LABELS = Object.freeze({
  ELIM: "Elim",
  BETHANY: "Bethany",
  EBENEZER: "Ebenezer",
});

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

function formatBlock(block) {
  if (!block) return "—";
  return `${BLOCK_LABELS[block] || block} Block`;
}

function renderWrappableEmail(email) {
  if (!email) return "—";
  const atIndex = email.indexOf("@");
  if (atIndex === -1) return email;
  return (
    <>
      {email.slice(0, atIndex + 1)}
      <wbr />
      {email.slice(atIndex + 1)}
    </>
  );
}

export function ComplaintCaseInspector({ complaint, userRole, showCaseDetails = true }) {
  const isFullReadRole = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
  const isAnonymised = Boolean(isFullReadRole && complaint.anonymisedAt);

  const activeAssignment = Array.isArray(complaint.assignments)
    ? complaint.assignments.find((a) => !a.endedAt) || null
    : complaint.currentAssignment || null;

  const categoryDisplay = complaint.categoryLabel || complaint.category || "—";
  const showAssignedDate = Boolean(activeAssignment?.assignedAt);
  const showSuggestedDept = Boolean(
    isFullReadRole && complaint.suggestedDepartmentKey && !complaint.departmentKey
  );

  return (
    <>
      {showCaseDetails && (
        <section aria-label="Case Details" className="px-3.5 py-3.5 space-y-2.5 sm:px-5 sm:py-4 sm:space-y-3">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">
            Case Details &amp; Assignment
          </h2>
          <dl className="space-y-2.5 text-[13px]">
            <div className="flex items-center justify-between gap-3">
              <dt className="shrink-0 text-[12.5px] text-[var(--text-tertiary)]">Status</dt>
              <dd className="min-w-0 text-right">
                <StatusBadge status={complaint.status} />
              </dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-[12.5px] text-[var(--text-tertiary)]">Department</dt>
              <dd className="min-w-0 text-right font-medium text-[var(--text-primary)] break-words">
                {formatDepartmentLabel(complaint.departmentKey)}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-[12.5px] text-[var(--text-tertiary)]">Category</dt>
              <dd className="min-w-0 text-right font-medium text-[var(--text-primary)] break-words">
                {categoryDisplay}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-[12.5px] text-[var(--text-tertiary)]">Submitted</dt>
              <dd className="min-w-0 text-right font-medium text-[var(--text-primary)] tabular-nums">
                <time dateTime={complaint.createdAt || undefined}>
                  {formatDateTime(complaint.createdAt)}
                </time>
              </dd>
            </div>
            {showAssignedDate && (
              <div className="flex items-start justify-between gap-3">
                <dt className="shrink-0 text-[12.5px] text-[var(--text-tertiary)]">Assigned</dt>
                <dd className="min-w-0 text-right font-medium text-[var(--text-primary)] tabular-nums">
                  {formatDateTime(activeAssignment.assignedAt)}
                </dd>
              </div>
            )}
            {showSuggestedDept && (
              <div className="flex items-start justify-between gap-3">
                <dt className="shrink-0 text-[12.5px] text-[var(--text-tertiary)]">Suggested</dt>
                <dd className="min-w-0 text-right font-medium text-[var(--text-secondary)] break-words">
                  {formatDepartmentLabel(complaint.suggestedDepartmentKey)}
                </dd>
              </div>
            )}
          </dl>
        </section>
      )}

      <section aria-label="Guest & Stay" className="px-3.5 py-3.5 space-y-2.5 sm:px-5 sm:py-4 sm:space-y-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">
          Guest &amp; Privacy
        </h2>
        <dl className="space-y-2.5 text-[13px]">
          <div className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-[12.5px] text-[var(--text-tertiary)]">Guest</dt>
            <dd className="min-w-0 text-right font-medium text-[var(--text-primary)] break-words">
              {isAnonymised ? "Anonymised Guest" : complaint.guestName || "—"}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-[12.5px] text-[var(--text-tertiary)]">Room / Apartment</dt>
            <dd className="min-w-0 text-right font-medium text-[var(--text-primary)]">
              {isAnonymised ? "—" : complaint.roomNumber || "—"}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-[12.5px] text-[var(--text-tertiary)]">Block</dt>
            <dd className="min-w-0 text-right font-medium text-[var(--text-primary)]">
              {isAnonymised ? "—" : formatBlock(complaint.block)}
            </dd>
          </div>

          {isFullReadRole && (
            <>
              <div className="flex items-start justify-between gap-3">
                <dt className="shrink-0 text-[12.5px] text-[var(--text-tertiary)]">Guest Email</dt>
                <dd className="min-w-0 flex-1 text-right font-medium text-[var(--text-primary)] break-words">
                  {isAnonymised ? "Anonymised" : renderWrappableEmail(complaint.email)}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="shrink-0 text-[12.5px] text-[var(--text-tertiary)]">Guest Phone</dt>
                <dd className="min-w-0 text-right font-medium text-[var(--text-primary)] tabular-nums">
                  {isAnonymised ? "Anonymised" : complaint.phone || "—"}
                </dd>
              </div>
            </>
          )}

          <div className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-[12.5px] text-[var(--text-tertiary)]">Privacy</dt>
            <dd className="min-w-0 text-right font-medium text-[var(--text-primary)]">
              {isAnonymised ? "Anonymised" : "Standard"}
            </dd>
          </div>
        </dl>
      </section>
    </>
  );
}
