import { Alert, Card, CardContent, CardHeader, CardTitle } from "@shared/components/ui/index.js";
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

export function ComplaintOverviewCard({ complaint, userRole }) {
  const isFullReadRole = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
  const isAnonymised = Boolean(isFullReadRole && complaint.anonymisedAt);

  const activeAssignment = Array.isArray(complaint.assignments)
    ? complaint.assignments.find((a) => !a.endedAt) || null
    : complaint.currentAssignment || null;

  return (
    <Card className="rounded-xl">
      <CardHeader className="border-b border-[var(--border-hairline)] pb-4">
        <CardTitle>Complaint Overview</CardTitle>
      </CardHeader>

      <CardContent className="pt-5 space-y-5">
        {isAnonymised && (
          <Alert tone="info" title="Guest identity anonymised">
            Personal details were permanently anonymised on{" "}
            {formatDateTime(complaint.anonymisedAt)}. Complaint narrative and operational records
            are preserved.
          </Alert>
        )}

        <dl className="grid grid-cols-1 gap-4 text-[14px] sm:grid-cols-2">
          <div>
            <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
              Guest Name
            </dt>
            <dd className="mt-1 font-medium text-[var(--text-primary)]">
              {isAnonymised ? "Anonymised Guest" : complaint.guestName || "—"}
            </dd>
          </div>

          <div>
            <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
              Room / Apartment
            </dt>
            <dd className="mt-1 font-medium text-[var(--text-primary)]">
              {isAnonymised ? "—" : complaint.roomNumber || "—"}
            </dd>
          </div>

          <div>
            <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
              Block
            </dt>
            <dd className="mt-1 font-medium text-[var(--text-primary)]">
              {isAnonymised ? "—" : formatBlock(complaint.block)}
            </dd>
          </div>

          {isFullReadRole && (
            <>
              <div>
                <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                  Guest Email
                </dt>
                <dd className="mt-1 font-medium text-[var(--text-primary)] break-all">
                  {isAnonymised ? "Anonymised" : complaint.email || "—"}
                </dd>
              </div>

              <div>
                <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                  Guest Phone
                </dt>
                <dd className="mt-1 font-medium text-[var(--text-primary)] tabular-nums">
                  {isAnonymised ? "Anonymised" : complaint.phone || "—"}
                </dd>
              </div>
            </>
          )}

          <div>
            <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
              Submitted
            </dt>
            <dd className="mt-1 font-medium text-[var(--text-primary)] tabular-nums">
              {formatDateTime(complaint.createdAt)}
            </dd>
          </div>

          <div>
            <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
              Category
            </dt>
            <dd className="mt-1 font-medium text-[var(--text-primary)]">
              {complaint.categoryLabel || complaint.category || "—"}
            </dd>
          </div>

          <div>
            <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
              Current Assignment
            </dt>
            <dd className="mt-1 font-medium text-[var(--text-primary)]">
              {complaint.departmentKey ? formatDepartmentLabel(complaint.departmentKey) : "Unassigned"}
              {activeAssignment?.assignedAt && (
                <span className="mt-0.5 block text-xs font-normal text-[var(--text-tertiary)] tabular-nums">
                  Assigned {formatDateTime(activeAssignment.assignedAt)}
                </span>
              )}
            </dd>
          </div>

          {isFullReadRole && complaint.suggestedDepartmentKey && !complaint.departmentKey && (
            <div>
              <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                Suggested Department
              </dt>
              <dd className="mt-1 font-medium text-[var(--text-secondary)]">
                {formatDepartmentLabel(complaint.suggestedDepartmentKey)}
              </dd>
            </div>
          )}
        </dl>

        <div className="space-y-2 border-t border-[var(--border-hairline)] pt-5">
          <h3 className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
            Complaint Description
          </h3>
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 p-4 text-[14px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-words">
            {complaint.description}
          </div>
        </div>

        {complaint.resolutionSummary && (
          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold tracking-[0.06em] text-[var(--semantic-success-text)] uppercase">
              Approved Resolution Summary
            </h3>
            <div className="rounded-xl border border-[var(--semantic-success-border)] bg-[var(--semantic-success-bg)]/60 p-4 text-[14px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
              {complaint.resolutionSummary}
            </div>
          </div>
        )}

        {isFullReadRole && complaint.rejectionReason && (
          <Alert tone="error" title="Internal Rejection Reason (Never Shown to Guests)">
            {complaint.rejectionReason}
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
