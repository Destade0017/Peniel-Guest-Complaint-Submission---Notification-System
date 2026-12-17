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
  ConfirmDialog,
} from "@shared/components/ui/index.js";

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
  onRevokeTrackingToken,
  onRegenerateTrackingToken,
}) {
  const isAuthorisedRole = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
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
    } catch {
      setCopyStatus("Copy failed — select and copy manually.");
    }
  }

  return (
    <section aria-label="Guest Tracking Token Controls">
      <Card>
        <CardHeader className="border-b border-[var(--border-hairline)] pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Guest Tracking Link &amp; Access</CardTitle>
              <CardDescription>
                Manage guest tracking-token access for this complaint. Revoking or regenerating a
                token only affects guest tracking access and never deletes complaint records.
              </CardDescription>
            </div>
            {isAnonymised ? (
              <Badge tone="neutral">Disabled (Anonymised)</Badge>
            ) : effectiveRevokedAt ? (
              <Badge tone="error">Token Revoked</Badge>
            ) : regeneratedInfo ? (
              <Badge tone="sage">Link Regenerated</Badge>
            ) : null}
          </div>
        </CardHeader>

        <CardContent className="pt-5 space-y-4">
          {isAnonymised ? (
            <Alert tone="info" title="Tracking controls unavailable">
              Tracking tokens cannot be revoked or regenerated after a complaint has been
              anonymised.
            </Alert>
          ) : (
            <>
              {isTerminal && (
                <Alert tone="info" title="Terminal complaint tracking policy">
                  This complaint is {complaint.status === "CLOSED" ? "closed" : "rejected"}. Any
                  regenerated tracking link automatically expires 30 days after regeneration.
                </Alert>
              )}

              {effectiveRevokedAt && (
                <Alert tone="warning" title="Guest tracking access revoked">
                  Guest tracking access was revoked on {formatDateTime(effectiveRevokedAt)}. The
                  complaint record and history remain intact. Regenerate a new link if guest access
                  needs to be restored.
                </Alert>
              )}

              {regeneratedInfo?.trackingUrl && (
                <div className="rounded-xl border border-[var(--semantic-success-border)] bg-[var(--semantic-success-bg)]/60 p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-[13px] font-semibold text-[var(--semantic-success-text)]">
                        New one-time guest tracking link generated
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                        Shown once in memory only. Copy and share it with the guest if needed; it
                        will clear when you leave this page.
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

                  {copyStatus && copyStatus !== "Copied" && (
                    <p className="text-xs text-[var(--semantic-error-text)]">{copyStatus}</p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="danger"
                  loading={busyAction === "revoke-token"}
                  disabled={isBusy}
                  onClick={() => setRevokeConfirmOpen(true)}
                >
                  Revoke Tracking Link
                </Button>

                <Button
                  variant="secondary"
                  loading={busyAction === "regenerate-token"}
                  disabled={isBusy}
                  onClick={() => setRegenerateConfirmOpen(true)}
                >
                  Regenerate Tracking Link
                </Button>
              </div>
            </>
          )}
        </CardContent>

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
          confirmVariant="amber"
          loading={busyAction === "regenerate-token"}
        />
      </Card>
    </section>
  );
}
