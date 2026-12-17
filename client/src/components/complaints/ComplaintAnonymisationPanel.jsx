import { useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Modal,
} from "@shared/components/ui/index.js";

export function addCalendarMonthsUtc(date, months) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const targetMonthIndex = month + months;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetYear, normalizedMonth + 1, 0)
  ).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  return new Date(
    Date.UTC(
      targetYear,
      normalizedMonth,
      clampedDay,
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds()
    )
  );
}

export function evaluateAnonymisationEligibility(complaint, now = new Date()) {
  if (complaint?.anonymisedAt) {
    return { state: "ALREADY_ANONYMISED", eligibleAt: null };
  }

  if (complaint?.status !== "CLOSED" && complaint?.status !== "REJECTED") {
    return { state: "NOT_TERMINAL", eligibleAt: null };
  }

  const rawTerminal =
    complaint.status === "CLOSED" ? complaint.closedAt : complaint.rejectedAt;
  if (!rawTerminal) {
    return { state: "UNKNOWN_TIMESTAMP", eligibleAt: null };
  }

  const terminalDate = new Date(rawTerminal);
  if (Number.isNaN(terminalDate.getTime())) {
    return { state: "UNKNOWN_TIMESTAMP", eligibleAt: null };
  }

  const eligibleAt = addCalendarMonthsUtc(terminalDate, 12);
  if (now.getTime() < eligibleAt.getTime()) {
    return { state: "WAITING_PERIOD", eligibleAt };
  }

  return { state: "ELIGIBLE", eligibleAt };
}

function formatDateTime(isoOrDate) {
  if (!isoOrDate) return "—";
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ComplaintAnonymisationPanel({
  complaint,
  userRole,
  busyAction,
  onAnonymise,
}) {
  const isManagement = userRole === "MANAGEMENT";
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);

  if (!isManagement) {
    return null;
  }

  const isBusy = Boolean(busyAction);
  const eligibility = evaluateAnonymisationEligibility(complaint);

  function handleCloseDialog() {
    if (busyAction === "anonymise") return;
    setConfirmOpen(false);
    setAcknowledged(false);
  }

  async function handleConfirmAnonymise() {
    if (isBusy || !acknowledged || eligibility.state !== "ELIGIBLE") return;
    await onAnonymise();
    setConfirmOpen(false);
    setAcknowledged(false);
  }

  return (
    <section aria-label="Guest PII Anonymisation">
      <Card>
        <CardHeader className="border-b border-[var(--border-hairline)] pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Guest PII Anonymisation</CardTitle>
              <CardDescription>
                Management-controlled, permanent removal of guest identity fields after the 12-month
                post-closure retention period.
              </CardDescription>
            </div>
            {eligibility.state === "ALREADY_ANONYMISED" && (
              <Badge tone="neutral">Anonymised</Badge>
            )}
            {eligibility.state === "ELIGIBLE" && (
              <Badge tone="warning">Eligible for Anonymisation</Badge>
            )}
            {eligibility.state === "WAITING_PERIOD" && (
              <Badge tone="info">Retention Period Active</Badge>
            )}
          </div>
        </CardHeader>

        <CardContent className="pt-5 space-y-4">
          {eligibility.state === "ALREADY_ANONYMISED" && (
            <Alert tone="info" title="Guest PII permanently anonymised">
              Guest identity fields were permanently anonymised on{" "}
              {formatDateTime(complaint.anonymisedAt)}. Complaint narratives, internal notes,
              operational records, and audit history remain preserved.
            </Alert>
          )}

          {eligibility.state === "NOT_TERMINAL" && (
            <Alert tone="info" title="Not eligible for anonymisation">
              Only CLOSED or REJECTED complaints can be anonymised, and only after at least 12 full
              calendar months have elapsed since closure or rejection.
            </Alert>
          )}

          {eligibility.state === "UNKNOWN_TIMESTAMP" && (
            <Alert tone="warning" title="Anonymisation eligibility unavailable">
              This complaint is missing its terminal closure or rejection timestamp, so eligibility
              cannot be confirmed.
            </Alert>
          )}

          {eligibility.state === "WAITING_PERIOD" && (
            <Alert tone="info" title="Within 12-month retention period">
              This complaint is not yet eligible for anonymisation. It becomes eligible on or after{" "}
              <strong className="font-semibold">{formatDateTime(eligibility.eligibleAt)}</strong>{" "}
              (12 full calendar months after{" "}
              {complaint.status === "CLOSED" ? "closure" : "rejection"}).
            </Alert>
          )}

          {eligibility.state === "ELIGIBLE" && (
            <div className="space-y-4">
              <Alert tone="warning" title="Eligible for permanent guest PII anonymisation">
                At least 12 months have elapsed since this complaint was{" "}
                {complaint.status === "CLOSED" ? "closed" : "rejected"}. Management may permanently
                anonymise guest identity fields while preserving operational records and audit
                history.
              </Alert>

              <div>
                <Button
                  variant="danger"
                  loading={busyAction === "anonymise"}
                  disabled={isBusy}
                  onClick={() => {
                    setAcknowledged(false);
                    setConfirmOpen(true);
                  }}
                >
                  Anonymise Guest PII
                </Button>
              </div>
            </div>
          )}
        </CardContent>

        <Modal
          open={confirmOpen}
          onClose={handleCloseDialog}
          title="Permanently anonymise guest PII?"
          description="This action is permanent and cannot be undone. Review every consequence carefully before confirming."
          footer={
            <>
              <Button
                variant="secondary"
                onClick={handleCloseDialog}
                disabled={busyAction === "anonymise"}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={handleConfirmAnonymise}
                loading={busyAction === "anonymise"}
                disabled={isBusy || !acknowledged}
              >
                Permanently Anonymise Guest PII
              </Button>
            </>
          }
        >
          <div className="space-y-4 text-[13px] text-[var(--text-secondary)]">
            <ul className="list-disc space-y-1.5 pl-5 leading-relaxed">
              <li>
                <strong className="font-semibold text-[var(--text-primary)]">
                  Permanent &amp; irreversible:
                </strong>{" "}
                Guest name, email, phone number, room number, and block will be permanently removed.
              </li>
              <li>
                <strong className="font-semibold text-[var(--text-primary)]">
                  Tracking &amp; pending emails:
                </strong>{" "}
                Guest tracking access will be permanently revoked, and any pending guest
                notifications will be scrubbed and prevented from sending.
              </li>
              <li>
                <strong className="font-semibold text-[var(--text-primary)]">
                  Records preserved:
                </strong>{" "}
                Complaint narratives, internal notes, operational history, and audit records are
                retained and will not be deleted.
              </li>
              <li>
                <strong className="font-semibold text-[var(--text-primary)]">
                  Important limitations:
                </strong>{" "}
                Free-text narratives or notes may still contain personal information, and emails
                already sent to the guest cannot be recalled.
              </li>
            </ul>

            <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={acknowledged}
                disabled={busyAction === "anonymise"}
                onChange={(e) => setAcknowledged(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[var(--border-control)] accent-[var(--semantic-error-solid)]"
              />
              <span className="text-xs font-medium text-[var(--text-primary)]">
                I understand this action is permanent, irreversible, and removes guest identity
                fields while preserving operational records.
              </span>
            </label>
          </div>
        </Modal>
      </Card>
    </section>
  );
}
