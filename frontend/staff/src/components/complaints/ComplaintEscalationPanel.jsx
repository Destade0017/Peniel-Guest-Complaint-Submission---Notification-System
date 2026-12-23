import { useRef, useState } from "react";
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
  Textarea,
} from "@shared/components/ui/index.js";

function generateAttentionRequestId() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `attn-${globalThis.crypto.randomUUID()}`;
  }
  return `attn-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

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

export function ComplaintEscalationPanel({
  complaint,
  userRole,
  busyAction,
  escalationFieldErrors = {},
  onEscalate,
  onAcknowledgeEscalation,
  onRequestManagementAttention,
}) {
  const isManagement = userRole === "MANAGEMENT";
  const isFrontDesk = userRole === "FRONT_DESK";

  // Management formal escalation state
  const [escalationReason, setEscalationReason] = useState("");
  const [escalationLocalErrors, setEscalationLocalErrors] = useState({});
  const [escalateConfirmOpen, setEscalateConfirmOpen] = useState(false);
  const [acknowledgeConfirmOpen, setAcknowledgeConfirmOpen] = useState(false);

  // Front Desk management-attention state
  const [attentionReason, setAttentionReason] = useState("");
  const [attentionLocalErrors, setAttentionLocalErrors] = useState({});
  // Stable content-bound idempotency snapshot: { id, reason }
  const pendingAttentionRef = useRef(null);

  if (!isManagement && !isFrontDesk) {
    return null;
  }

  const isBusy = Boolean(busyAction);
  const hasEscalation = Boolean(complaint.escalationRequestedAt);
  const isPendingAcknowledgement = Boolean(
    complaint.escalationRequestedAt && !complaint.escalationAcknowledgedAt
  );
  const isAcknowledged = Boolean(
    complaint.escalationRequestedAt && complaint.escalationAcknowledgedAt
  );
  const attentionHistory = Array.isArray(complaint.updates)
    ? complaint.updates.filter(
        (u) =>
          u.authorRole === "FRONT_DESK" &&
          typeof u.message === "string" &&
          u.message.startsWith("[Management Attention Request]")
      )
    : [];

  // ─── MANAGEMENT: Formal Escalation & Acknowledgement ──────────────────────
  if (isManagement) {
    function handleEscalateSubmit(event) {
      event.preventDefault();
      if (isBusy || isPendingAcknowledgement) return;

      const trimmed = escalationReason.trim();
      if (trimmed.length < 3) {
        setEscalationLocalErrors({
          reason: "Escalation reason must be at least 3 characters.",
        });
        return;
      }
      if (trimmed.length > 1500) {
        setEscalationLocalErrors({
          reason: "Escalation reason must be 1500 characters or fewer.",
        });
        return;
      }
      setEscalationLocalErrors({});
      setEscalateConfirmOpen(true);
    }

    async function handleConfirmEscalate() {
      if (isBusy) return;
      const res = await onEscalate({ reason: escalationReason.trim() });
      setEscalateConfirmOpen(false);
      if (res?.ok) {
        setEscalationReason("");
      }
    }

    async function handleConfirmAcknowledge() {
      if (isBusy) return;
      await onAcknowledgeEscalation();
      setAcknowledgeConfirmOpen(false);
    }

    return (
      <section aria-label="Formal Escalation">
        <Card>
          <CardHeader className="border-b border-[var(--border-hairline)] pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Formal Escalation</CardTitle>
                <CardDescription>
                  Management-controlled formal escalation. Notifies Management and any actively
                  assigned department.
                </CardDescription>
              </div>
              {isPendingAcknowledgement && <Badge tone="error">Pending Acknowledgement</Badge>}
              {isAcknowledged && <Badge tone="sage">Escalation Acknowledged</Badge>}
            </div>
          </CardHeader>

          <CardContent className="pt-5 space-y-5">
            {isPendingAcknowledgement && (
              <div className="space-y-4">
                <Alert
                  tone="error"
                  title="Active unacknowledged formal escalation"
                  action={
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={isBusy}
                      loading={busyAction === "acknowledge-escalation"}
                      onClick={() => setAcknowledgeConfirmOpen(true)}
                    >
                      Acknowledge Escalation
                    </Button>
                  }
                >
                  <p className="font-medium">{complaint.escalationReason}</p>
                  <p className="mt-1 text-xs opacity-90">
                    Escalated on {formatDateTime(complaint.escalationRequestedAt)}. Acknowledge this
                    escalation before issuing another formal escalation.
                  </p>
                </Alert>
              </div>
            )}

            {isAcknowledged && (
              <Alert tone="info" title="Previous formal escalation acknowledged">
                <p>{complaint.escalationReason}</p>
                <p className="mt-1 text-xs opacity-90">
                  Escalated {formatDateTime(complaint.escalationRequestedAt)} &middot; Acknowledged{" "}
                  {formatDateTime(complaint.escalationAcknowledgedAt)}
                </p>
              </Alert>
            )}

            {!isPendingAcknowledgement && (
              <form onSubmit={handleEscalateSubmit} noValidate className="space-y-4">
                <Textarea
                  id="formal-escalation-reason"
                  label={isAcknowledged ? "Re-Escalation Reason" : "Formal Escalation Reason"}
                  required
                  rows={3}
                  value={escalationReason}
                  disabled={isBusy}
                  hint="3 to 1500 characters."
                  error={escalationLocalErrors.reason || escalationFieldErrors.reason}
                  placeholder="Describe why this complaint requires formal escalation..."
                  onChange={(e) => {
                    setEscalationReason(e.target.value);
                    setEscalationLocalErrors({});
                  }}
                />
                <Button
                  type="submit"
                  variant="danger"
                  loading={busyAction === "escalate"}
                  disabled={isBusy}
                >
                  {isAcknowledged ? "Re-Escalate Complaint" : "Formally Escalate Complaint"}
                </Button>
              </form>
            )}

            {attentionHistory.length > 0 && (
              <div className="space-y-2 border-t border-[var(--border-hairline)] pt-4">
                <h3 className="text-xs font-semibold tracking-[0.06em] text-[var(--text-muted)] uppercase">
                  Front Desk Attention Requests ({attentionHistory.length})
                </h3>
                <ol className="space-y-2">
                  {attentionHistory.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 px-3.5 py-2.5 text-[13px] text-[var(--text-primary)]"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                        <span className="font-medium text-[var(--text-secondary)]">
                          {item.authorLabel || "Front Desk"}
                        </span>
                        <span>{formatDateTime(item.createdAt)}</span>
                      </div>
                      <p className="mt-1">
                        {item.message.replace(/^\[Management Attention Request\]\s*/, "")}
                      </p>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </CardContent>

          <ConfirmDialog
            open={escalateConfirmOpen}
            onClose={() => setEscalateConfirmOpen(false)}
            onConfirm={handleConfirmEscalate}
            title="Formally escalate this complaint?"
            description="This records a formal Management escalation and queues escalation notifications for Management and any currently assigned active department."
            confirmLabel="Confirm Escalation"
            confirmVariant="danger"
            loading={busyAction === "escalate"}
          />

          <ConfirmDialog
            open={acknowledgeConfirmOpen}
            onClose={() => setAcknowledgeConfirmOpen(false)}
            onConfirm={handleConfirmAcknowledge}
            title="Acknowledge formal escalation?"
            description="Marks the current formal escalation as acknowledged by Management in the audit record."
            confirmLabel="Confirm Acknowledgement"
            confirmVariant="primary"
            loading={busyAction === "acknowledge-escalation"}
          />
        </Card>
      </section>
    );
  }

  // ─── FRONT DESK: Request Management Attention (NOT Formal Escalation) ────
  async function handleAttentionSubmit(event) {
    event.preventDefault();
    if (isBusy) return;

    const trimmed = attentionReason.trim();
    if (trimmed.length < 3) {
      setAttentionLocalErrors({
        reason: "Attention request reason must be at least 3 characters.",
      });
      return;
    }
    if (trimmed.length > 1500) {
      setAttentionLocalErrors({
        reason: "Attention request reason must be 1500 characters or fewer.",
      });
      return;
    }

    setAttentionLocalErrors({});

    const prev = pendingAttentionRef.current;
    const isExactRetry = prev !== null && prev.reason === trimmed;
    const requestId = isExactRetry ? prev.id : generateAttentionRequestId();
    pendingAttentionRef.current = { id: requestId, reason: trimmed };

    const res = await onRequestManagementAttention({
      reason: trimmed,
      clientRequestId: requestId,
    });

    if (res?.ok) {
      setAttentionReason("");
      pendingAttentionRef.current = null;
    }
  }

  return (
    <section aria-label="Management Attention">
      <Card>
        <CardHeader className="border-b border-[var(--border-hairline)] pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Request Management Attention</CardTitle>
              <CardDescription>
                Flag this complaint for Management review. Requesting Management attention does not
                formally escalate the complaint.
              </CardDescription>
            </div>
            {isPendingAcknowledgement && <Badge tone="error">Formally Escalated</Badge>}
          </div>
        </CardHeader>

        <CardContent className="pt-5 space-y-5">
          {hasEscalation && (
            <Alert
              tone={isPendingAcknowledgement ? "warning" : "info"}
              title={
                isPendingAcknowledgement
                  ? "Formal escalation active (Management-managed)"
                  : "Previous formal escalation acknowledged"
              }
            >
              <p>{complaint.escalationReason}</p>
              <p className="mt-1 text-xs opacity-90">
                Escalated {formatDateTime(complaint.escalationRequestedAt)}
                {isAcknowledged
                  ? ` · Acknowledged ${formatDateTime(complaint.escalationAcknowledgedAt)}`
                  : ""}
              </p>
            </Alert>
          )}

          {attentionHistory.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold tracking-[0.06em] text-[var(--text-muted)] uppercase">
                Previous Attention Requests ({attentionHistory.length})
              </h3>
              <ol className="space-y-2">
                {attentionHistory.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 px-3.5 py-2.5 text-[13px] text-[var(--text-primary)]"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                      <span className="font-medium text-[var(--text-secondary)]">
                        {item.authorLabel || "Front Desk"}
                      </span>
                      <span>{formatDateTime(item.createdAt)}</span>
                    </div>
                    <p className="mt-1">{item.message.replace(/^\[Management Attention Request\]\s*/, "")}</p>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <form onSubmit={handleAttentionSubmit} noValidate className="space-y-4">
            <Textarea
              id="management-attention-reason"
              label="Reason for Management Attention"
              required
              rows={3}
              value={attentionReason}
              disabled={isBusy}
              hint="3 to 1500 characters. Sends an internal notification to Management only."
              error={attentionLocalErrors.reason || escalationFieldErrors.reason}
              placeholder="Explain why Management review is needed..."
              onChange={(e) => {
                setAttentionReason(e.target.value);
                setAttentionLocalErrors({});
              }}
            />

            <Button
              type="submit"
              variant="secondary"
              loading={busyAction === "request-attention"}
              disabled={isBusy}
            >
              Request Management Attention
            </Button>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
