import { useState } from "react";
import { formatDepartmentLabel } from "../../pages/StaffDashboardPage.jsx";
import { StatusBadge } from "@shared/components/StatusBadge.jsx";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Select,
  Textarea,
} from "@shared/components/ui/index.js";

const UPDATE_KIND_OPTIONS = Object.freeze([
  { value: "NOTE", label: "Note" },
  { value: "ACTION_TAKEN", label: "Action Taken" },
  { value: "PROGRESS", label: "Progress" },
]);

const UPDATE_KIND_LABELS = Object.freeze(
  Object.fromEntries(UPDATE_KIND_OPTIONS.map((k) => [k.value, k.label]))
);

const RESOLUTION_TONES = Object.freeze({
  PENDING: "warning",
  APPROVED: "success",
  RETURNED: "error",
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

export function ComplaintTimelinePanel({
  complaint,
  userRole,
  busyAction,
  noteFieldErrors = {},
  onAddUpdate,
}) {
  const isFullReadRole = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
  const isDepartment = userRole === "DEPARTMENT";
  const isTerminal = complaint.status === "CLOSED" || complaint.status === "REJECTED";
  const canAddUpdate = isFullReadRole || (isDepartment && !isTerminal);
  const isBusy = Boolean(busyAction);

  const [message, setMessage] = useState("");
  const [kind, setKind] = useState("NOTE");
  const [visibility, setVisibility] = useState("INTERNAL");
  const [localErrors, setLocalErrors] = useState({});

  const updates = Array.isArray(complaint.updates) ? complaint.updates : [];
  const resolutions = Array.isArray(complaint.resolutions) ? complaint.resolutions : [];
  const statusHistory = isFullReadRole && Array.isArray(complaint.statusHistory)
    ? complaint.statusHistory
    : [];
  const assignments = isFullReadRole && Array.isArray(complaint.assignments)
    ? complaint.assignments
    : [];

  async function handleUpdateSubmit(e) {
    e.preventDefault();
    if (isBusy || !canAddUpdate) return;

    const trimmed = message.trim();
    if (trimmed.length < 5) {
      setLocalErrors({ message: "Update message must be at least 5 characters." });
      return;
    }
    if (trimmed.length > 1500) {
      setLocalErrors({ message: "Update message must be 1500 characters or fewer." });
      return;
    }

    setLocalErrors({});
    const effectiveVisibility = isDepartment ? "INTERNAL" : visibility;
    const res = await onAddUpdate({
      message: trimmed,
      kind,
      visibility: effectiveVisibility,
    });
    if (res?.ok) {
      setMessage("");
      setKind("NOTE");
      setVisibility("INTERNAL");
    }
  }

  return (
    <div className="space-y-6">
      {/* Updates & Internal Notes */}
      <Card className="rounded-xl">
        <CardHeader className="border-b border-[var(--border-hairline)] pb-4">
          <CardTitle>Updates &amp; Internal Notes</CardTitle>
          <CardDescription>
            {isDepartment
              ? "Internal operational notes visible only to staff. Departments cannot publish guest-visible updates."
              : "Record internal staff notes (never shown to guests) or guest-visible progress entries."}
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-5 space-y-5">
          {updates.length === 0 ? (
            <p className="text-[14px] text-[var(--text-tertiary)]">No updates recorded yet.</p>
          ) : (
            <ol className="space-y-3">
              {updates.map((item) => {
                const isGuestVisible = item.visibility === "GUEST_VISIBLE";
                return (
                  <li
                    key={item.id}
                    className={`rounded-xl border border-l-[3px] p-4 space-y-2 ${
                      isGuestVisible
                        ? "border-[var(--semantic-info-border)] border-l-[var(--semantic-info-text)] bg-[var(--semantic-info-bg)]/50"
                        : "border-[var(--border-hairline)] border-l-[var(--text-secondary)] bg-[var(--bg-subtle)]/75"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                          {item.authorLabel || item.authorRole}
                        </span>
                        <Badge tone={isGuestVisible ? "info" : "neutral"} dot={false}>
                          {isGuestVisible ? "Guest Visible" : "Internal"}
                        </Badge>
                        {item.kind && (
                          <Badge tone="neutral" dot={false}>
                            {UPDATE_KIND_LABELS[item.kind] || item.kind}
                          </Badge>
                        )}
                      </div>
                      <span className="text-xs text-[var(--text-tertiary)] tabular-nums">
                        {formatDateTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="text-[14px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-words">
                      {item.message}
                    </p>
                    <p
                      className={`text-[11px] font-medium ${
                        isGuestVisible
                          ? "text-[var(--semantic-info-text)]"
                          : "text-[var(--text-tertiary)]"
                      }`}
                    >
                      {isGuestVisible
                        ? "Visible on guest tracking page"
                        : "Staff only · Never shown to guest"}
                    </p>
                  </li>
                );
              })}
            </ol>
          )}

          {canAddUpdate ? (
            <form
              onSubmit={handleUpdateSubmit}
              noValidate
              className="space-y-4 border-t border-[var(--border-hairline)] pt-5"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  id="update-kind"
                  label="Update Type"
                  value={kind}
                  disabled={isBusy}
                  onChange={(e) => setKind(e.target.value)}
                >
                  {UPDATE_KIND_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>

                {isFullReadRole && (
                  <Select
                    id="update-visibility"
                    label="Visibility"
                    value={visibility}
                    disabled={isBusy}
                    onChange={(e) => setVisibility(e.target.value)}
                  >
                    <option value="INTERNAL">Internal Note (Staff Only)</option>
                    <option value="GUEST_VISIBLE">Guest-Visible Update</option>
                  </Select>
                )}
              </div>

              <div
                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                  !isDepartment && visibility === "GUEST_VISIBLE"
                    ? "border-[var(--semantic-info-border)] bg-[var(--semantic-info-bg)]/60 text-[var(--semantic-info-text)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                }`}
              >
                {!isDepartment && visibility === "GUEST_VISIBLE"
                  ? "Guest-visible entry — appears on the guest tracking page (does not send an automatic email)."
                  : "Staff-only internal note — never shown or emailed to the guest."}
              </div>

              <Textarea
                id="update-message"
                label={isDepartment ? "Internal Note" : "Update Message"}
                required
                rows={3}
                value={message}
                disabled={isBusy}
                hint="5 to 1500 characters."
                error={localErrors.message || noteFieldErrors.message}
                placeholder={
                  isDepartment
                    ? "Record inspection findings or internal coordination notes..."
                    : "Write an internal note or guest-visible progress entry..."
                }
                onChange={(e) => {
                  setMessage(e.target.value);
                  setLocalErrors({});
                }}
              />

              <Button
                type="submit"
                variant="primary"
                loading={busyAction === "add-update"}
                disabled={isBusy}
              >
                {isDepartment
                  ? "Add Internal Note"
                  : visibility === "GUEST_VISIBLE"
                    ? "Post Guest-Visible Update"
                    : "Add Internal Note"}
              </Button>
            </form>
          ) : (
            <p className="border-t border-[var(--border-hairline)] pt-4 text-xs text-[var(--text-tertiary)]">
              Departments cannot add notes to closed or rejected complaints.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Resolution Proposals */}
      {resolutions.length > 0 && (
        <Card>
          <CardHeader className="border-b border-[var(--border-hairline)] pb-4">
            <CardTitle>Resolution Proposals</CardTitle>
          </CardHeader>
          <CardContent className="pt-5">
            <ol className="space-y-3">
              {resolutions.map((res) => (
                <li
                  key={res.id}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                        {res.submittedByLabel || "Department"}
                      </span>
                      <Badge tone={RESOLUTION_TONES[res.status] || "neutral"}>
                        {res.status}
                      </Badge>
                    </div>
                    <span className="text-xs text-[var(--text-muted)]">
                      {formatDateTime(res.submittedAt)}
                    </span>
                  </div>
                  <p className="text-[14px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
                    {res.summary}
                  </p>
                  {res.reviewNote && (
                    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                      <strong className="font-semibold text-[var(--text-primary)]">
                        {res.reviewedByLabel || "Management"}:
                      </strong>{" "}
                      {res.reviewNote}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}

      {/* Status & Assignment Timelines — Management & Front Desk ONLY */}
      {isFullReadRole && (statusHistory.length > 0 || assignments.length > 0) && (
        <div className="grid grid-cols-1 gap-6">
          <Card className="rounded-xl">
            <CardHeader className="border-b border-[var(--border-hairline)] pb-4">
              <CardTitle>Status History</CardTitle>
            </CardHeader>
            <CardContent className="pt-5">
              {statusHistory.length === 0 ? (
                <p className="text-[14px] text-[var(--text-tertiary)]">No status transitions yet.</p>
              ) : (
                <ol className="space-y-3">
                  {statusHistory.map((entry) => (
                    <li
                      key={entry.id}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 p-3.5 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {entry.fromStatus && (
                            <>
                              <StatusBadge status={entry.fromStatus} />
                              <span aria-hidden="true" className="text-xs text-[var(--text-tertiary)]">
                                &rarr;
                              </span>
                            </>
                          )}
                          <StatusBadge status={entry.toStatus} />
                        </div>
                        <span className="text-xs text-[var(--text-tertiary)] tabular-nums">
                          {formatDateTime(entry.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">
                        By {entry.changedByLabel || entry.changedByRole}
                      </p>
                      {entry.note && (
                        <p className="text-[13px] text-[var(--text-primary)]">{entry.note}</p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-xl">
            <CardHeader className="border-b border-[var(--border-hairline)] pb-4">
              <CardTitle>Assignment History</CardTitle>
            </CardHeader>
            <CardContent className="pt-5">
              {assignments.length === 0 ? (
                <p className="text-[14px] text-[var(--text-tertiary)]">No assignments recorded yet.</p>
              ) : (
                <ol className="space-y-3">
                  {assignments.map((a) => (
                    <li
                      key={a.id}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 p-3.5 space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                          {a.fromDepartmentKey
                            ? `${formatDepartmentLabel(a.fromDepartmentKey)} → ${formatDepartmentLabel(a.toDepartmentKey)}`
                            : formatDepartmentLabel(a.toDepartmentKey)}
                        </span>
                        <Badge tone={a.endedAt ? "neutral" : "sage"} dot={false}>
                          {a.endedAt ? "Ended" : "Active"}
                        </Badge>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                        Assigned by {a.assignedByLabel || "Management"} on{" "}
                        {formatDateTime(a.assignedAt)}
                      </p>
                      {a.reason && (
                        <p className="text-[13px] text-[var(--text-primary)]">{a.reason}</p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
