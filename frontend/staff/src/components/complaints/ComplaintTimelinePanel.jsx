import { useId, useRef, useState } from "react";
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
  embedded = false,
  onAddUpdate,
}) {
  const isFullReadRole = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
  const isBusy = Boolean(busyAction);

  const baseId = useId();
  const composerPanelId = `${baseId}-composer`;
  const tabRefs = useRef({});

  const [activeTab, setActiveTab] = useState("updates");
  const [composerOpen, setComposerOpen] = useState(false);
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
  const statusHistory =
    isFullReadRole && Array.isArray(complaint.statusHistory) ? complaint.statusHistory : [];
  const assignments =
    isFullReadRole && Array.isArray(complaint.assignments) ? complaint.assignments : [];

  const tabs = [
    { id: "updates", label: "Updates", count: updates.length },
    { id: "resolutions", label: "Resolutions", count: resolutions.length },
    ...(isFullReadRole
      ? [
          {
            id: "audit",
            label: "Audit Trail",
            count: statusHistory.length + assignments.length,
          },
        ]
      : []),
  ];

  const effectiveTab = tabs.some((t) => t.id === activeTab) ? activeTab : "updates";

  function handleTabKeyDown(event) {
    const currentIndex = tabs.findIndex((t) => t.id === effectiveTab);
    if (currentIndex === -1) return;

    let nextIndex = -1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (currentIndex + 1) % tabs.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    }

    if (nextIndex === -1) return;
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    setActiveTab(nextTab.id);
    tabRefs.current[nextTab.id]?.focus();
  }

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
      setComposerOpen(false);
      setActiveTab("updates");
    }
  }

  const headerContent = (
    <>
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
        <div className="min-w-0 flex-1">
          {embedded ? (
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">
              Activity History
            </h2>
          ) : (
            <CardTitle className="text-[16px]">Activity History</CardTitle>
          )}
          <p className="mt-1 text-[12.5px] text-[var(--text-tertiary)]">
            {isFullReadRole
              ? "Tracking updates, resolutions, and complaint audit trail."
              : "Historical updates and resolution proposals."}
          </p>
        </div>

        {isFullReadRole && (
          <Button
            type="button"
            variant={composerOpen ? "ghost" : "secondary"}
            size="sm"
            className="shrink-0 self-start"
            aria-expanded={composerOpen}
            aria-controls={composerPanelId}
            disabled={isBusy}
            onClick={() => {
              setLocalErrors({});
              setComposerOpen((prev) => !prev);
            }}
          >
            {composerOpen ? "Cancel" : "Post Guest Update"}
          </Button>
        )}
      </div>

      <div
        role="tablist"
        aria-label="Activity history views"
        onKeyDown={handleTabKeyDown}
        className={
          embedded
            ? "mt-3 flex flex-wrap items-center gap-1.5"
            : `mt-3.5 grid gap-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1 ${
                isFullReadRole ? "grid-cols-3" : "grid-cols-2"
              }`
        }
      >
        {tabs.map((tab) => {
          const isSelected = effectiveTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              id={`${baseId}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              className={
                embedded
                  ? [
                      "inline-flex min-h-8 items-center justify-center gap-1 rounded-full border px-3 py-1 text-[12px] font-medium leading-tight transition-colors duration-[var(--duration-fast)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 cursor-pointer",
                      isSelected
                        ? "border-[var(--staff-navy)] bg-[var(--staff-navy)] text-white"
                        : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted-surface)] hover:text-[var(--text-primary)]",
                    ].join(" ")
                  : [
                      "inline-flex min-h-[38px] sm:min-h-[34px] flex-wrap items-center justify-center gap-1 rounded-[8px] px-2 py-1.5 text-[12px] sm:text-[13px] font-medium leading-tight transition-[background-color,color,box-shadow] duration-[var(--duration-fast)] ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] cursor-pointer",
                      isSelected
                        ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                    ].join(" ")
              }
            >
              <span>{tab.label}</span>
              <span
                className={`text-[11px] font-normal tabular-nums ${
                  embedded && isSelected ? "text-white/80" : "text-[var(--text-tertiary)]"
                }`}
              >
                ({tab.count})
              </span>
            </button>
          );
        })}
      </div>
    </>
  );

  const bodyContent = (
    <>
        {isFullReadRole && composerOpen && (
          <div
            id={composerPanelId}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 p-4"
          >
            <form onSubmit={handleUpdateSubmit} noValidate className="space-y-3.5">
              <div className="rounded-lg border border-[var(--semantic-info-border)] bg-[var(--semantic-info-bg)]/60 px-3 py-2 text-xs font-medium text-[var(--semantic-info-text)]">
                Guest-visible tracking update — appears on the guest tracking page (does not send an
                automatic email). Use Messages for internal staff conversation.
              </div>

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

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={busyAction === "add-update"}
                  disabled={isBusy}
                >
                  Post Guest-Visible Update
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => {
                    setLocalErrors({});
                    setComposerOpen(false);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </div>
        )}

        <div
          role="tabpanel"
          id={`${baseId}-panel-${effectiveTab}`}
          aria-labelledby={`${baseId}-tab-${effectiveTab}`}
          className="space-y-4"
        >
          {effectiveTab === "updates" &&
            (updates.length === 0 ? (
              <p className="py-4 text-[14px] text-[var(--text-tertiary)]">
                No tracking updates or historical notes recorded yet.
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
            ))}

          {effectiveTab === "resolutions" &&
            (resolutions.length === 0 ? (
              <p className="py-4 text-[14px] text-[var(--text-tertiary)]">
                No resolution proposals submitted yet.
              </p>
            ) : (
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
                      <span className="text-xs text-[var(--text-tertiary)] tabular-nums">
                        {formatDateTime(res.submittedAt)}
                      </span>
                    </div>
                    <p className="text-[14px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-words">
                      {res.summary}
                    </p>
                    {res.reviewNote && (
                      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)] break-words">
                        <strong className="font-semibold text-[var(--text-primary)]">
                          {res.reviewedByLabel || "Management"}:
                        </strong>{" "}
                        {res.reviewNote}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            ))}

          {effectiveTab === "audit" &&
            isFullReadRole &&
            (statusHistory.length === 0 && assignments.length === 0 ? (
              <p className="py-4 text-[14px] text-[var(--text-tertiary)]">
                No status transitions or department assignments recorded yet.
              </p>
            ) : (
              <div className="space-y-5">
                <section className="space-y-3">
                  <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Status History
                  </h3>
                  {statusHistory.length === 0 ? (
                    <p className="text-[14px] text-[var(--text-tertiary)]">
                      No status transitions yet.
                    </p>
                  ) : (
                    <ol className="space-y-2.5">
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
                            <p className="text-[13px] text-[var(--text-primary)] break-words">
                              {entry.note}
                            </p>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                </section>

                <section className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
                  <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Assignment History
                  </h3>
                  {assignments.length === 0 ? (
                    <p className="text-[14px] text-[var(--text-tertiary)]">
                      No assignments recorded yet.
                    </p>
                  ) : (
                    <ol className="space-y-2.5">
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
                            <p className="text-[13px] text-[var(--text-primary)] break-words">
                              {a.reason}
                            </p>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </div>
            ))}
        </div>
    </>
  );

  if (embedded) {
    return (
      <section className="space-y-4 border-t border-[var(--border-hairline)] pt-6">
        <div className="space-y-1">{headerContent}</div>
        <div className="space-y-4">{bodyContent}</div>
      </section>
    );
  }

  return (
    <Card className="rounded-xl">
      <CardHeader className="border-b border-[var(--border-hairline)] pb-3.5">
        {headerContent}
      </CardHeader>
      <CardContent className="pt-4 space-y-4">{bodyContent}</CardContent>
    </Card>
  );
}
