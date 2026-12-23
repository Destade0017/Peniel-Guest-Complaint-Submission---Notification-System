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
  const isBusy = Boolean(busyAction);

  const [message, setMessage] = useState("");
  const [kind, setKind] = useState("NOTE");
  const [localErrors, setLocalErrors] = useState({});

  const updates = Array.isArray(complaint.updates)
    ? complaint.updates.filter(
        (u) =>
          !(
            u.authorRole === "FRONT_DESK" &&
            typeof u.message === "string" &&
            u.message.startsWith("[Management Attention Request]")
          )
      )
    : [];
  const resolutions = Array.isArray(complaint.resolutions) ? complaint.resolutions : [];
  const statusHistory = isFullReadRole && Array.isArray(complaint.statusHistory)
    ? complaint.statusHistory
    : [];
  const assignments = isFullReadRole && Array.isArray(complaint.assignments)
    ? complaint.assignments
    : [];

  async function handleUpdateSubmit(e) {
    e.preventDefault();
    if (isBusy || !isFullReadRole) return;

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
    const res = await onAddUpdate({
      message: trimmed,
      kind,
      visibility: "GUEST_VISIBLE",
    });
    if (res?.ok) {
      setMessage("");
      setKind("NOTE");
    }
  }

  const showHistorySubsections =
    isFullReadRole && (statusHistory.length > 0 || assignments.length > 0);

  return (
    <Card className="rounded-xl">
      <CardHeader className="border-b border-[var(--border-hairline)] pb-4">
        <CardTitle>Activity History</CardTitle>
        <CardDescription>
          {isFullReadRole
            ? "Guest-visible tracking updates, historical staff notes, resolution proposals, and complaint history. Use Messages for internal staff conversation."
            : "Historical updates and resolution proposals recorded for this complaint. Use Messages for internal staff conversation."}
        </CardDescription>
      </CardHeader>

      <CardContent className="pt-5 space-y-6">
        {/* Updates & Historical Notes */}
        <div className="space-y-4">
          {updates.length === 0 ? (
            <p className="text-[14px] text-[var(--text-tertiary)]">
              No tracking updates or historical notes recorded.
            </p>
          ) : (
            <ol className="space-y-3">
              {updates.map((item) => {
                const isGuestVisible = item.visibility === "GUEST_VISIBLE";
                return (
                  <li
                    key={item.id}
                    className={`relative overflow-hidden rounded-xl border p-4 pl-[18px] space-y-2 before:content-[''] before:absolute before:inset-y-0 before:left-0 before:w-[3px] ${
                      isGuestVisible
                        ? "border-[var(--semantic-info-border)] bg-[var(--semantic-info-bg)]/50 before:bg-[var(--semantic-info-text)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-subtle)]/75 before:bg-[var(--text-secondary)]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                          {item.authorLabel || item.authorRole}
                        </span>
                        <Badge tone={isGuestVisible ? "info" : "neutral"} dot={false}>
                          {isGuestVisible ? "Guest Visible" : "Historical Internal Note"}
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
                        : "Historical staff note · Read only · Never shown to guest"}
                    </p>
                  </li>
                );
              })}
            </ol>
          )}

          {isFullReadRole && (
            <form
              onSubmit={handleUpdateSubmit}
              noValidate
              className="space-y-4 border-t border-[var(--border-hairline)] pt-5"
            >
              <div className="max-w-xs">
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
              </div>

              <div className="rounded-lg border border-[var(--semantic-info-border)] bg-[var(--semantic-info-bg)]/60 px-3 py-2 text-xs font-medium text-[var(--semantic-info-text)]">
                Guest-visible tracking update — appears on the guest tracking page (does not send an
                automatic email). Use Messages for internal staff conversation.
              </div>

              <Textarea
                id="update-message"
                label="Guest-Visible Tracking Update"
                required
                rows={3}
                value={message}
                disabled={isBusy}
                hint="5 to 1500 characters."
                error={localErrors.message || noteFieldErrors.message}
                placeholder="Write a progress update or explanation to show on the guest tracking page..."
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
                Post Guest-Visible Update
              </Button>
            </form>
          )}
        </div>

        {/* Resolution Proposals */}
        {resolutions.length > 0 && (
          <section className="space-y-3 border-t border-[var(--border-hairline)] pt-5">
            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
              Resolution Proposals
            </h3>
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
          </section>
        )}

        {/* Status & Assignment Timelines — Management & Front Desk ONLY */}
        {showHistorySubsections && (
          <>
            <section className="space-y-3 border-t border-[var(--border-hairline)] pt-5">
              <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Status History
              </h3>
              {statusHistory.length === 0 ? (
                <p className="text-[14px] text-[var(--text-tertiary)]">
                  No status transitions yet.
                </p>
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
                              <span
                                aria-hidden="true"
                                className="text-xs text-[var(--text-tertiary)]"
                              >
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
            </section>

            <section className="space-y-3 border-t border-[var(--border-hairline)] pt-5">
              <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Assignment History
              </h3>
              {assignments.length === 0 ? (
                <p className="text-[14px] text-[var(--text-tertiary)]">
                  No assignments recorded yet.
                </p>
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
            </section>
          </>
        )}
      </CardContent>
    </Card>
  );
}
