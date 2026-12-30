import { useState } from "react";
import { Badge, Button, ConfirmDialog } from "@shared/components/ui/index.js";
import { useToast } from "../toast/index.js";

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

export function ComplaintTrackingControls({
  complaint,
  userRole,
  busyAction,
  embedded = false,
  onRevokeTrackingToken,
  onRegenerateTrackingToken,
}) {
  const toast = useToast();
  const isAuthorisedRole = userRole === "MANAGEMENT";
  const [controlsExpanded, setControlsExpanded] = useState(false);
  const [revokeConfirmOpen, setRevokeConfirmOpen] = useState(false);
  const [regenerateConfirmOpen, setRegenerateConfirmOpen] = useState(false);
  // In-memory-only one-time regenerated tracking link; cleared on unmount, complaint switch, or revoke
  const [regeneratedInfo, setRegeneratedInfo] = useState(null);
  const [revokedAt, setRevokedAt] = useState(null);
  const [copyStatus, setCopyStatus] = useState("");

  if (!isAuthorisedRole) {
    return null;
  }

  const isBusy = Boolean(busyAction);
  const isAnonymised = Boolean(complaint.anonymisedAt);
  const isTerminal = complaint.status === "CLOSED" || complaint.status === "REJECTED";
  const effectiveRevokedAt = revokedAt || complaint.trackingTokenRevokedAt || null;
  const effectiveExpiresAt =
    regeneratedInfo?.trackingTokenExpiresAt ?? complaint.trackingTokenExpiresAt ?? null;

  async function handleConfirmRevoke() {
    if (isBusy || isAnonymised) return;
    const res = await onRevokeTrackingToken();
    setRevokeConfirmOpen(false);
    if (res?.ok) {
      setRegeneratedInfo(null);
      setCopyStatus("");
      setRevokedAt(res.data?.trackingTokenRevokedAt || new Date().toISOString());
    }
  }

  async function handleConfirmRegenerate() {
    if (isBusy || isAnonymised) return;
    const res = await onRegenerateTrackingToken();
    setRegenerateConfirmOpen(false);
    if (res?.ok) {
      setRevokedAt(null);
      setCopyStatus("");
      setRegeneratedInfo({
        trackingUrl: typeof res.data?.trackingUrl === "string" ? res.data.trackingUrl : "",
        trackingTokenExpiresAt: res.data?.trackingTokenExpiresAt ?? null,
      });
    }
  }

  async function handleCopyUrl() {
    if (!regeneratedInfo?.trackingUrl) return;
    try {
      await navigator.clipboard?.writeText(regeneratedInfo.trackingUrl);
      setCopyStatus("Copied");
      toast.success("Tracking link copied to clipboard.");
    } catch {
      setCopyStatus("");
      toast.error("Copy failed — select and copy manually.");
    }
  }

  return (
    <section
      aria-label="Guest Tracking Token Controls"
      className={
        embedded
          ? "space-y-3"
          : "rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3.5 shadow-[var(--shadow-xs)] space-y-3"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2
            className={
              embedded
                ? "text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]"
                : "text-[13px] font-semibold text-[var(--text-primary)]"
            }
          >
            Guest Tracking Access
          </h2>
          {isAnonymised ? (
            <Badge tone="neutral">Disabled (Anonymised)</Badge>
          ) : effectiveRevokedAt ? (
            <Badge tone="error">Token Revoked</Badge>
          ) : regeneratedInfo ? (
            <Badge tone="sage">Link Regenerated</Badge>
          ) : null}
        </div>
        {!isAnonymised && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="shrink-0"
            aria-expanded={controlsExpanded}
            aria-controls="tracking-token-controls-panel"
            onClick={() => setControlsExpanded((prev) => !prev)}
          >
            {controlsExpanded ? "Hide Controls" : "Manage Access"}
          </Button>
        )}
      </div>

      {isAnonymised ? (
        <div className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 px-3 py-2 text-xs text-[var(--text-secondary)]">
          <p className="font-medium text-[var(--text-primary)]">Tracking controls unavailable</p>
          <p className="mt-0.5">
            Tracking tokens cannot be revoked or regenerated after a complaint has been anonymised.
          </p>
        </div>
      ) : (
        <>
          {effectiveRevokedAt && (
            <div className="rounded-[10px] border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-bg)]/50 px-3 py-2 text-xs text-[var(--text-primary)] space-y-0.5">
              <p className="font-semibold">Guest tracking access revoked</p>
              <p className="text-[var(--text-secondary)] tabular-nums">
                Revoked {formatDateTime(effectiveRevokedAt)}. Complaint records remain intact;
                regenerate a new link to restore guest access.
              </p>
            </div>
          )}

          {regeneratedInfo?.trackingUrl && (
            <div className="rounded-[10px] border border-[var(--semantic-success-border)] bg-[var(--semantic-success-bg)]/60 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[13px] font-semibold text-[var(--semantic-success-text)]">
                    New one-time guest tracking link generated
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)] tabular-nums">
                    Shown once in memory only. Copy and share it with the guest if needed; it will
                    clear when you leave this page.
                    {effectiveExpiresAt
                      ? ` Expires ${formatDateTime(effectiveExpiresAt)}.`
                      : " No automatic expiry while complaint remains active."}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setRegeneratedInfo(null);
                    setCopyStatus("");
                  }}
                >
                  Hide Link
                </Button>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="block flex-1 overflow-x-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] break-all">
                  {regeneratedInfo.trackingUrl}
                </code>
                <Button variant="secondary" size="sm" onClick={handleCopyUrl}>
                  {copyStatus === "Copied" ? "Copied" : "Copy Tracking Link"}
                </Button>
              </div>
            </div>
          )}

          {controlsExpanded && (
            <div
              id="tracking-token-controls-panel"
              className="space-y-3 border-t border-[var(--border-hairline)] pt-3"
            >
              <p className="text-xs text-[var(--text-secondary)]">
                Revoking or regenerating a token only affects guest tracking access and never
                deletes complaint records.
              </p>

              {isTerminal && (
                <div className="rounded-[10px] border border-[var(--semantic-info-border)] bg-[var(--semantic-info-bg)]/50 px-3 py-2 text-xs text-[var(--semantic-info-text)]">
                  <p className="font-semibold">Terminal complaint tracking policy</p>
                  <p className="mt-0.5">
                    This complaint is {complaint.status === "CLOSED" ? "closed" : "rejected"}. Any
                    regenerated tracking link automatically expires 30 days after regeneration.
                  </p>
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row lg:flex-col">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={busyAction === "regenerate-token"}
                  disabled={isBusy}
                  className="w-full sm:w-auto lg:w-full"
                  onClick={() => setRegenerateConfirmOpen(true)}
                >
                  Regenerate Tracking Link
                </Button>

                <Button
                  type="button"
                  variant="dangerSoft"
                  size="sm"
                  loading={busyAction === "revoke-token"}
                  disabled={isBusy}
                  className="w-full sm:w-auto lg:w-full"
                  onClick={() => setRevokeConfirmOpen(true)}
                >
                  Revoke Tracking Link
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={revokeConfirmOpen}
        onClose={() => setRevokeConfirmOpen(false)}
        onConfirm={handleConfirmRevoke}
        title="Revoke guest tracking link?"
        description="Immediately disables the guest's current tracking link and reference lookup access. This does not delete the complaint or its historical records."
        confirmLabel="Confirm Revocation"
        confirmVariant="danger"
        loading={busyAction === "revoke-token"}
      />

      <ConfirmDialog
        open={regenerateConfirmOpen}
        onClose={() => setRegenerateConfirmOpen(false)}
        onConfirm={handleConfirmRegenerate}
        title="Regenerate guest tracking link?"
        description="Replaces the previous tracking token immediately (invalidating any old link) and generates a new one-time tracking link shown only in this view."
        confirmLabel="Confirm Regeneration"
        confirmVariant="primary"
        loading={busyAction === "regenerate-token"}
      />
    </section>
  );
}
