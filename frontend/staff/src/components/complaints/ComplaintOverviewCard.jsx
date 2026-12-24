import { Alert, Card, CardContent } from "@shared/components/ui/index.js";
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

export function ComplaintOverviewCard({ complaint, userRole }) {
  const isFullReadRole = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
  const isAnonymised = Boolean(isFullReadRole && complaint.anonymisedAt);

  const activeAssignment = Array.isArray(complaint.assignments)
    ? complaint.assignments.find((a) => !a.endedAt) || null
    : complaint.currentAssignment || null;

  const showAssignedDate = Boolean(activeAssignment?.assignedAt);
  const showSuggestedDept = Boolean(
    isFullReadRole && complaint.suggestedDepartmentKey && !complaint.departmentKey
  );
  const hasTrailingMeta = showAssignedDate || showSuggestedDept;
  const gridColsClass = isFullReadRole
    ? "sm:grid-cols-3"
    : showAssignedDate
      ? "sm:grid-cols-2"
      : "sm:grid-cols-3";

  return (
    <Card className="rounded-xl">
      <CardContent className="pt-5 sm:pt-6 space-y-5">
        {isAnonymised && (
          <Alert tone="info" title="Guest identity anonymised">
            Personal details were permanently anonymised on{" "}
            {formatDateTime(complaint.anonymisedAt)}. Complaint narrative and operational records
            are preserved.
          </Alert>
        )}

        <section aria-label="Complaint Description" className="space-y-2">
          <h2 className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
            Complaint Description
          </h2>
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/65 px-4 py-3.5 text-[15px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-words">
            {complaint.description}
          </div>
        </section>

        <section
          aria-label="Guest & Stay"
          className="border-t border-[var(--border-hairline)] pt-4 space-y-3"
        >
          <h3 className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
            Guest &amp; Stay
          </h3>
          <dl className={`grid grid-cols-2 gap-x-5 gap-y-3 text-[13px] ${gridColsClass}`}>
            <div className="col-span-2 sm:col-span-1">
              <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                Guest Name
              </dt>
              <dd className="mt-1 font-medium text-[var(--text-primary)]">
                {isAnonymised ? "Anonymised Guest" : complaint.guestName || "—"}
              </dd>
            </div>

            <div className="col-span-1">
              <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                Room / Apartment
              </dt>
              <dd className="mt-1 font-medium text-[var(--text-primary)]">
                {isAnonymised ? "—" : complaint.roomNumber || "—"}
              </dd>
            </div>

            <div className="col-span-1">
              <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                Block
              </dt>
              <dd className="mt-1 font-medium text-[var(--text-primary)]">
                {isAnonymised ? "—" : formatBlock(complaint.block)}
              </dd>
            </div>

            {isFullReadRole && (
              <>
                <div className={`min-w-0 col-span-2 ${hasTrailingMeta ? "sm:col-span-1" : "sm:col-span-2"}`}>
                  <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                    Guest Email
                  </dt>
                  <dd className="mt-1 font-medium text-[var(--text-primary)] break-words">
                    {isAnonymised ? "Anonymised" : renderWrappableEmail(complaint.email)}
                  </dd>
                </div>

                <div className="col-span-2 sm:col-span-1">
                  <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                    Guest Phone
                  </dt>
                  <dd className="mt-1 font-medium text-[var(--text-primary)] tabular-nums">
                    {isAnonymised ? "Anonymised" : complaint.phone || "—"}
                  </dd>
                </div>
              </>
            )}

            {showAssignedDate && (
              <div className="col-span-2 sm:col-span-1">
                <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                  Assigned
                </dt>
                <dd className="mt-1 font-medium text-[var(--text-primary)] tabular-nums">
                  {formatDateTime(activeAssignment.assignedAt)}
                </dd>
              </div>
            )}

            {showSuggestedDept && (
              <div className="col-span-2 sm:col-span-1">
                <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                  Suggested Department
                </dt>
                <dd className="mt-1 font-medium text-[var(--text-secondary)]">
                  {formatDepartmentLabel(complaint.suggestedDepartmentKey)}
                </dd>
              </div>
            )}
          </dl>
        </section>

        {complaint.resolutionSummary && (
          <div className="space-y-1.5">
            <h3 className="text-[11px] font-semibold tracking-[0.06em] text-[var(--semantic-success-text)] uppercase">
              Approved Resolution Summary
            </h3>
            <div className="rounded-xl border border-[var(--semantic-success-border)] bg-[var(--semantic-success-bg)]/60 p-4 text-[14px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-words">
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
