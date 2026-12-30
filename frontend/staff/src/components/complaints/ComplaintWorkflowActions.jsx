import { useEffect, useState } from "react";
import {
  CANONICAL_DEPARTMENT_OPTIONS,
  formatDepartmentLabel,
} from "../../pages/StaffDashboardPage.jsx";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Modal,
  Select,
  Textarea,
} from "@shared/components/ui/index.js";

const CANONICAL_KEYS = new Set(CANONICAL_DEPARTMENT_OPTIONS.map((d) => d.value));

export function ComplaintWorkflowActions({
  complaint,
  userRole,
  busyAction,
  actionFieldErrors = {},
  embedded = false,
  onAssign,
  onReassign,
  onReject,
  onStartWork,
  onSubmitResolution,
  onApproveResolution,
  onReturnResolution,
  onCloseLegacyResolved,
}) {
  const isBusy = Boolean(busyAction);
  const sectionShellClass = embedded
    ? "space-y-3"
    : "rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3.5 shadow-[var(--shadow-xs)] space-y-3";
  const headingClass = embedded
    ? "text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]"
    : "text-[13px] font-semibold text-[var(--text-primary)]";
  const status = complaint.status;

  // Management — Assign / Approve modal
  const suggestedDefault = CANONICAL_KEYS.has(complaint.suggestedDepartmentKey)
    ? complaint.suggestedDepartmentKey
    : "";
  const [assignDept, setAssignDept] = useState(suggestedDefault);
  const [assignNote, setAssignNote] = useState("");
  const [assignErrors, setAssignErrors] = useState({});
  const [approveModalOpen, setApproveModalOpen] = useState(false);

  // Management — Reassign
  const [reassignDept, setReassignDept] = useState("");
  const [reassignReason, setReassignReason] = useState("");
  const [reassignErrors, setReassignErrors] = useState({});
  const [reassignModalOpen, setReassignModalOpen] = useState(false);

  // Management — Reject
  const [rejectReason, setRejectReason] = useState("");
  const [rejectErrors, setRejectErrors] = useState({});
  const [rejectConfirmOpen, setRejectConfirmOpen] = useState(false);

  // Management — Approve / Return Resolution
  const [reviewNote, setReviewNote] = useState("");
  const [reviewErrors, setReviewErrors] = useState({});
  const [approveConfirmOpen, setApproveConfirmOpen] = useState(false);

  // Management — Legacy RESOLVED -> CLOSED
  const [legacyCloseNote, setLegacyCloseNote] = useState("");
  const [legacyCloseConfirmOpen, setLegacyCloseConfirmOpen] = useState(false);

  // Department — Submit Resolution
  const [resolutionSummary, setResolutionSummary] = useState("");
  const [resolutionErrors, setResolutionErrors] = useState({});

  useEffect(() => {
    setAssignDept(suggestedDefault);
  }, [complaint.id, suggestedDefault]);

  // ─── MANAGEMENT ──────────────────────────────────────────────────────────
  if (userRole === "MANAGEMENT") {
    if (status === "SUBMITTED") {
      async function handleAssignSubmit(e) {
        e?.preventDefault?.();
        if (isBusy) return;
        const errs = {};
        if (!assignDept) errs.departmentKey = "Select a target department.";
        if (assignNote.trim().length > 1000) {
          errs.note = "Assignment note must be 1000 characters or fewer.";
        }
        if (Object.keys(errs).length > 0) {
          setAssignErrors(errs);
          return;
        }
        setAssignErrors({});
        const res = await onAssign({
          departmentKey: assignDept,
          note: assignNote.trim() || undefined,
        });
        if (res?.ok) {
          setApproveModalOpen(false);
          setAssignNote("");
        } else if (!res?.hasFieldErrors) {
          setApproveModalOpen(false);
        }
      }

      async function confirmReject() {
        if (isBusy) return;
        const trimmed = rejectReason.trim();
        if (!trimmed) {
          setRejectErrors({ reason: "Rejection reason is required." });
          return;
        }
        if (trimmed.length > 1000) {
          setRejectErrors({ reason: "Rejection reason must be 1000 characters or fewer." });
          return;
        }
        setRejectErrors({});
        const res = await onReject({ reason: trimmed });
        if (res?.ok) {
          setRejectConfirmOpen(false);
          setRejectReason("");
        } else if (!res?.hasFieldErrors) {
          setRejectConfirmOpen(false);
        }
      }

      return (
        <section
          aria-label="Complaint Review Actions"
          className={sectionShellClass}
        >
          <h2 className={headingClass}>
            Complaint Review
          </h2>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row lg:flex-col">
            <Button
              type="button"
              variant="primary"
              disabled={isBusy}
              className="w-full sm:flex-1 lg:flex-none"
              onClick={() => {
                setAssignErrors({});
                setApproveModalOpen(true);
              }}
            >
              Approve Complaint
            </Button>
            <Button
              type="button"
              variant="dangerSoft"
              disabled={isBusy}
              className="w-full sm:flex-1 lg:flex-none"
              onClick={() => {
                setRejectErrors({});
                setRejectConfirmOpen(true);
              }}
            >
              Reject Complaint
            </Button>
          </div>

          <Modal
            open={approveModalOpen}
            onClose={
              busyAction === "assign"
                ? undefined
                : () => {
                    setApproveModalOpen(false);
                    setAssignErrors({});
                  }
            }
            title="Approve & assign complaint"
            description="Select the operational department responsible for this complaint. The assigned team will be notified."
            footer={
              <>
                <Button
                  variant="secondary"
                  disabled={busyAction === "assign"}
                  onClick={() => {
                    setApproveModalOpen(false);
                    setAssignErrors({});
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="approve-complaint-form"
                  variant="primary"
                  loading={busyAction === "assign"}
                  disabled={isBusy}
                >
                  Approve &amp; Assign
                </Button>
              </>
            }
          >
            <form
              id="approve-complaint-form"
              onSubmit={handleAssignSubmit}
              noValidate
              className="space-y-4"
            >
              <Select
                id="assign-department"
                label="Target Department"
                required
                value={assignDept}
                disabled={isBusy}
                error={assignErrors.departmentKey || actionFieldErrors.departmentKey}
                onChange={(e) => {
                  setAssignDept(e.target.value);
                  setAssignErrors((prev) => ({ ...prev, departmentKey: undefined }));
                }}
              >
                <option value="">Select department...</option>
                {CANONICAL_DEPARTMENT_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </Select>

              <Textarea
                id="assign-note"
                label="Assignment Note (Optional)"
                rows={2}
                value={assignNote}
                disabled={isBusy}
                error={assignErrors.note || actionFieldErrors.note}
                placeholder="Optional internal guidance for the assigned department..."
                onChange={(e) => {
                  setAssignNote(e.target.value);
                  setAssignErrors((prev) => ({ ...prev, note: undefined }));
                }}
              />
            </form>
          </Modal>

          <ConfirmDialog
            open={rejectConfirmOpen}
            onClose={() => {
              setRejectConfirmOpen(false);
              setRejectErrors({});
            }}
            onConfirm={confirmReject}
            title="Reject this complaint?"
            description="Rejected complaints are terminal and cannot be reopened. The rejection reason remains internal and is never exposed to the guest."
            confirmLabel="Confirm Rejection"
            confirmVariant="danger"
            loading={busyAction === "reject"}
          >
            <Textarea
              id="reject-reason"
              label="Internal Rejection Reason"
              required
              rows={3}
              value={rejectReason}
              disabled={isBusy}
              error={rejectErrors.reason || actionFieldErrors.reason}
              placeholder="State why this complaint is being rejected..."
              onChange={(e) => {
                setRejectReason(e.target.value);
                setRejectErrors({});
              }}
            />
          </ConfirmDialog>
        </section>
      );
    }

    if (status === "ASSIGNED" || status === "IN_PROGRESS") {
      const hasExistingResolutions =
        Array.isArray(complaint.resolutions) && complaint.resolutions.length > 0;

      if (hasExistingResolutions) {
        return (
          <Alert tone="info" title="Reassignment unavailable">
            This complaint already has resolution records and cannot be reassigned.
          </Alert>
        );
      }

      const targetOptions = CANONICAL_DEPARTMENT_OPTIONS.filter(
        (d) => d.value !== complaint.departmentKey
      );

      async function handleReassignSubmit(e) {
        e?.preventDefault?.();
        if (isBusy) return;
        const errs = {};
        if (!reassignDept) errs.departmentKey = "Select a different department.";
        if (!reassignReason.trim()) {
          errs.reason = "Reassignment reason is required.";
        } else if (reassignReason.trim().length > 1000) {
          errs.reason = "Reassignment reason must be 1000 characters or fewer.";
        }
        if (Object.keys(errs).length > 0) {
          setReassignErrors(errs);
          return;
        }
        setReassignErrors({});
        const res = await onReassign({
          departmentKey: reassignDept,
          reason: reassignReason.trim(),
        });
        if (res?.ok) {
          setReassignModalOpen(false);
          setReassignDept("");
          setReassignReason("");
        } else if (!res?.hasFieldErrors) {
          setReassignModalOpen(false);
        }
      }

      return (
        <section
          aria-label="Reassign Department"
          className={sectionShellClass}
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between lg:flex-col lg:items-stretch">
            <div className="min-w-0">
              <h2 className={headingClass}>
                Reassign Department
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Assigned to{" "}
                <strong className="font-medium text-[var(--text-primary)]">
                  {formatDepartmentLabel(complaint.departmentKey)}
                </strong>
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isBusy}
              className="w-full sm:w-auto lg:w-full"
              onClick={() => {
                setReassignErrors({});
                setReassignModalOpen(true);
              }}
            >
              Reassign Complaint
            </Button>
          </div>

          <Modal
            open={reassignModalOpen}
            onClose={
              busyAction === "reassign"
                ? undefined
                : () => {
                    setReassignModalOpen(false);
                    setReassignErrors({});
                  }
            }
            title="Reassign complaint"
            description={`Currently assigned to ${formatDepartmentLabel(complaint.departmentKey)}. Reassigning transfers ownership and resets the status to Assigned.`}
            footer={
              <>
                <Button
                  variant="secondary"
                  disabled={busyAction === "reassign"}
                  onClick={() => {
                    setReassignModalOpen(false);
                    setReassignErrors({});
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="reassign-complaint-form"
                  variant="primary"
                  loading={busyAction === "reassign"}
                  disabled={isBusy}
                >
                  Confirm Reassignment
                </Button>
              </>
            }
          >
            <form
              id="reassign-complaint-form"
              onSubmit={handleReassignSubmit}
              noValidate
              className="space-y-4"
            >
              <Select
                id="reassign-department"
                label="New Department"
                required
                value={reassignDept}
                disabled={isBusy}
                error={reassignErrors.departmentKey || actionFieldErrors.departmentKey}
                onChange={(e) => {
                  setReassignDept(e.target.value);
                  setReassignErrors((prev) => ({ ...prev, departmentKey: undefined }));
                }}
              >
                <option value="">Select department...</option>
                {targetOptions.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </Select>

              <Textarea
                id="reassign-reason"
                label="Reassignment Reason"
                required
                rows={3}
                value={reassignReason}
                disabled={isBusy}
                error={reassignErrors.reason || actionFieldErrors.reason}
                placeholder="Explain why ownership is being transferred..."
                onChange={(e) => {
                  setReassignReason(e.target.value);
                  setReassignErrors((prev) => ({ ...prev, reason: undefined }));
                }}
              />
            </form>
          </Modal>
        </section>
      );
    }

    if (status === "RESOLUTION_SUBMITTED") {
      const pendingResolution = (complaint.resolutions || []).find((r) => r.status === "PENDING");

      async function confirmApprove() {
        const res = await onApproveResolution({
          reviewNote: reviewNote.trim() || undefined,
        });
        setApproveConfirmOpen(false);
        if (res?.ok) {
          setReviewNote("");
          setReviewErrors({});
        }
      }

      async function handleReturnClick() {
        if (isBusy) return;
        const trimmed = reviewNote.trim();
        if (!trimmed) {
          setReviewErrors({ reviewNote: "Review note is required when returning a resolution." });
          return;
        }
        if (trimmed.length > 1000) {
          setReviewErrors({ reviewNote: "Review note must be 1000 characters or fewer." });
          return;
        }
        setReviewErrors({});
        const res = await onReturnResolution({ reviewNote: trimmed });
        if (res?.ok) {
          setReviewNote("");
        }
      }

      const resolutionContent = (
        <div className="space-y-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {embedded ? (
                <h2 className={headingClass}>Review Proposed Resolution</h2>
              ) : (
                <CardTitle className="text-[15px]">Review Proposed Resolution</CardTitle>
              )}
              <Badge tone="warning">Pending Management Review</Badge>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Approve to permanently close this complaint, or return it to the assigned department
              for further work.
            </p>
          </div>

          {pendingResolution && (
            <div className="rounded-[10px] border border-[var(--border-hairline)] border-l-[3px] border-l-[var(--semantic-warning-solid)] bg-[var(--bg-subtle)]/75 p-3 space-y-1.5">
              <p className="text-xs font-medium text-[var(--text-tertiary)]">
                Submitted by {pendingResolution.submittedByLabel || "Assigned Department"}
              </p>
              <p className="text-[13.5px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-words">
                {pendingResolution.summary}
              </p>
            </div>
          )}

          <Textarea
            id="resolution-review-note"
            label="Management Review Note"
            rows={3}
            value={reviewNote}
            disabled={isBusy}
            hint="Optional when approving; required when returning a resolution for revision."
            error={reviewErrors.reviewNote || actionFieldErrors.reviewNote}
            placeholder="Add approval remarks or explain what needs to be revised..."
            onChange={(e) => {
              setReviewNote(e.target.value);
              setReviewErrors({});
            }}
          />

          <div className="flex flex-col gap-2 sm:flex-row lg:flex-col">
            <Button
              variant="primary"
              loading={busyAction === "approve"}
              disabled={isBusy}
              className="w-full sm:w-auto lg:w-full"
              onClick={() => setApproveConfirmOpen(true)}
            >
              Approve &amp; Close Complaint
            </Button>
            <Button
              variant="secondary"
              loading={busyAction === "return"}
              disabled={isBusy}
              className="w-full sm:w-auto lg:w-full"
              onClick={handleReturnClick}
            >
              Return Resolution
            </Button>
          </div>
        </div>
      );

      return embedded ? (
        <section aria-label="Review Proposed Resolution" className="space-y-3">
          {resolutionContent}
          <ConfirmDialog
            open={approveConfirmOpen}
            onClose={() => setApproveConfirmOpen(false)}
            onConfirm={confirmApprove}
            title="Approve resolution and close complaint?"
            description="Closing a complaint is permanent and cannot be reopened. The approved resolution will be recorded on the complaint."
            confirmLabel="Approve & Close"
            confirmVariant="primary"
            loading={busyAction === "approve"}
          />
        </section>
      ) : (
        <Card className="rounded-xl">
          <CardContent className="pt-5">{resolutionContent}</CardContent>
          <ConfirmDialog
            open={approveConfirmOpen}
            onClose={() => setApproveConfirmOpen(false)}
            onConfirm={confirmApprove}
            title="Approve resolution and close complaint?"
            description="Closing a complaint is permanent and cannot be reopened. The approved resolution will be recorded on the complaint."
            confirmLabel="Approve & Close"
            confirmVariant="primary"
            loading={busyAction === "approve"}
          />
        </Card>
      );
    }

    if (status === "RESOLVED") {
      const isLegacyEligible =
        (complaint.assignments || []).length === 0 && (complaint.resolutions || []).length === 0;

      if (!isLegacyEligible) {
        return (
          <Alert tone="warning" title="Legacy Resolved Record">
            This record is not eligible for legacy direct closure because v2 assignment or
            resolution history exists.
          </Alert>
        );
      }

      async function confirmLegacyClose() {
        const res = await onCloseLegacyResolved({
          note: legacyCloseNote.trim() || undefined,
        });
        setLegacyCloseConfirmOpen(false);
        if (res?.ok) {
          setLegacyCloseNote("");
        }
      }

      return (
        <Card className="rounded-xl">
          <CardHeader className="border-b border-[var(--border-hairline)] pb-3.5">
            <CardTitle className="text-[15px]">Close Historical Legacy Resolved Complaint</CardTitle>
            <CardDescription>
              Verified pre-v2 resolved record with no v2 assignments or resolution proposals.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <Textarea
              id="legacy-close-note"
              label="Closure Note (Optional)"
              rows={2}
              value={legacyCloseNote}
              disabled={isBusy}
              error={actionFieldErrors.note}
              placeholder="Optional closure note for audit history..."
              onChange={(e) => setLegacyCloseNote(e.target.value)}
            />
            <Button
              variant="primary"
              loading={busyAction === "legacy-close"}
              disabled={isBusy}
              onClick={() => setLegacyCloseConfirmOpen(true)}
            >
              Close Legacy Complaint
            </Button>
          </CardContent>

          <ConfirmDialog
            open={legacyCloseConfirmOpen}
            onClose={() => setLegacyCloseConfirmOpen(false)}
            onConfirm={confirmLegacyClose}
            title="Close historical resolved complaint?"
            description="This permanently moves the historical RESOLVED complaint to CLOSED and cannot be undone."
            confirmLabel="Confirm Closure"
            confirmVariant="primary"
            loading={busyAction === "legacy-close"}
          />
        </Card>
      );
    }

    return (
      <Alert tone="info" title={`Complaint ${status === "CLOSED" ? "Closed" : "Rejected"}`}>
        This complaint is in a terminal state and cannot be reopened. Use Messages for internal
        staff conversation or guest email follow-up, or post a guest-visible tracking update in
        Activity History if needed.
      </Alert>
    );
  }

  // ─── DEPARTMENT ──────────────────────────────────────────────────────────
  if (userRole === "DEPARTMENT") {
    if (status === "ASSIGNED") {
      return (
        <section
          aria-label="Department Action"
          className={sectionShellClass}
        >
          <div>
            <h2 className={headingClass}>
              Department Action
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Acknowledge assignment and begin working on this complaint.
            </p>
          </div>
          <Button
            variant="primary"
            size="md"
            loading={busyAction === "start-work"}
            disabled={isBusy}
            className="w-full sm:w-auto lg:w-full"
            onClick={() => onStartWork()}
          >
            Start Work
          </Button>
        </section>
      );
    }

    if (status === "IN_PROGRESS") {
      async function handleResolutionSubmit(e) {
        e.preventDefault();
        if (isBusy) return;
        const trimmed = resolutionSummary.trim();
        if (trimmed.length < 5) {
          setResolutionErrors({
            summary: "Resolution summary must be at least 5 characters.",
          });
          return;
        }
        if (trimmed.length > 2000) {
          setResolutionErrors({
            summary: "Resolution summary must be 2000 characters or fewer.",
          });
          return;
        }
        setResolutionErrors({});
        const res = await onSubmitResolution({ summary: trimmed });
        if (res?.ok) {
          setResolutionSummary("");
        }
      }

      const deptResolutionForm = (
        <form onSubmit={handleResolutionSubmit} noValidate className="space-y-4">
          <div className="space-y-1">
            {embedded ? (
              <h2 className={headingClass}>Submit Proposed Resolution</h2>
            ) : (
              <CardTitle className="text-[15px]">Submit Proposed Resolution</CardTitle>
            )}
            <p className="text-xs text-[var(--text-secondary)]">
              Describe the actions taken to resolve the issue. Management will review before closing
              the complaint.
            </p>
          </div>
          <Textarea
            id="department-resolution-summary"
            label="Resolution Summary"
            required
            rows={4}
            value={resolutionSummary}
            disabled={isBusy}
            hint="5 to 2000 characters."
            error={
              resolutionErrors.summary ||
              actionFieldErrors.summary ||
              actionFieldErrors.resolutionSummary
            }
            placeholder="Describe what was inspected, repaired, or resolved..."
            onChange={(e) => {
              setResolutionSummary(e.target.value);
              setResolutionErrors({});
            }}
          />
          <Button
            type="submit"
            variant="primary"
            loading={busyAction === "submit-resolution"}
            disabled={isBusy}
            className="w-full sm:w-auto lg:w-full"
          >
            Submit Resolution for Review
          </Button>
        </form>
      );

      return embedded ? (
        <section aria-label="Submit Proposed Resolution" className="space-y-3">
          {deptResolutionForm}
        </section>
      ) : (
        <Card className="rounded-xl">
          <CardContent className="pt-5">{deptResolutionForm}</CardContent>
        </Card>
      );
    }

    if (status === "RESOLUTION_SUBMITTED") {
      return (
        <Alert tone="info" title="Resolution awaiting Management review">
          Your proposed resolution has been submitted. Management will either approve and close the
          complaint or return it with feedback.
        </Alert>
      );
    }

    return (
      <Alert tone="info" title="Complaint is read-only">
        No department workflow actions are available for this complaint status.
      </Alert>
    );
  }

  // ─── FRONT DESK ──────────────────────────────────────────────────────────
  return (
    <section
      aria-label="Front Desk View"
      className={sectionShellClass}
    >
      <h2 className={headingClass}>Front Desk View</h2>
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
        Management oversees assignment, rejection, and closure decisions. You can post guest-visible
        tracking updates below, request Management attention, or use Communications for internal staff
        conversation and guest email.
      </p>
    </section>
  );
}
