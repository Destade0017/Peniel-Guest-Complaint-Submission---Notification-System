import { useRef, useState } from "react";
import {
  Badge,
  Button,
  ConfirmDialog,
  Modal,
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
  embedded = false,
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
  const [attentionModalOpen, setAttentionModalOpen] = useState(false);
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
    async function handleConfirmEscalate() {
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
      const res = await onEscalate({ reason: trimmed });
      if (res?.ok) {
        setEscalateConfirmOpen(false);
        setEscalationReason("");
      } else if (!res?.hasFieldErrors) {
        setEscalateConfirmOpen(false);
      }
    }

    async function handleConfirmAcknowledge() {
      if (isBusy) return;
      await onAcknowledgeEscalation();
      setAcknowledgeConfirmOpen(false);
    }

    const sectionShellClass = embedded
    ? "space-y-3"
    : "rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3.5 shadow-[var(--shadow-xs)] space-y-3";
  const headingClass = embedded
    ? "text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]"
    : "text-[13px] font-semibold text-[var(--text-primary)]";

  return (
      <section
        aria-label="Formal Escalation"
        className={sectionShellClass}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={headingClass}>
            Formal Escalation
          </h2>
          {isPendingAcknowledgement && <Badge tone="error">Pending Acknowledgement</Badge>}
          {isAcknowledged && <Badge tone="sage">Escalation Acknowledged</Badge>}
        </div>

        {isPendingAcknowledgement && (
          <div className="rounded-lg border border-[var(--semantic-error-border)] bg-[var(--semantic-error-bg)]/45 px-3 py-2.5 text-[13px] text-[var(--text-primary)] space-y-1">
            <p className="font-medium leading-snug break-words">{complaint.escalationReason}</p>
            <p className="text-xs text-[var(--text-secondary)] tabular-nums">
              Escalated {formatDateTime(complaint.escalationRequestedAt)}
            </p>
          </div>
        )}

        {isAcknowledged && (
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 px-3 py-2.5 text-[13px] text-[var(--text-primary)] space-y-1">
            <p className="leading-snug break-words">{complaint.escalationReason}</p>
            <p className="text-xs text-[var(--text-tertiary)] tabular-nums">
              Escalated {formatDateTime(complaint.escalationRequestedAt)} &middot; Acknowledged{" "}
              {formatDateTime(complaint.escalationAcknowledgedAt)}
            </p>
          </div>
        )}

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {!isPendingAcknowledgement ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isBusy}
              onClick={() => {
                setEscalationLocalErrors({});
                setEscalateConfirmOpen(true);
              }}
            >
              Escalate Complaint
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={isBusy}
              loading={busyAction === "acknowledge-escalation"}
              onClick={() => setAcknowledgeConfirmOpen(true)}
            >
              Acknowledge Escalation
            </Button>
          )}
        </div>

        {attentionHistory.length > 0 && (
          <div className="space-y-2 border-t border-[var(--border-hairline)] pt-3">
            <h3 className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
              Front Desk Attention Requests ({attentionHistory.length})
            </h3>
            <ol className="space-y-2">
              {attentionHistory.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 px-3.5 py-2.5 text-[13px] text-[var(--text-primary)]"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-tertiary)]">
                    <span className="font-medium text-[var(--text-secondary)]">
                      {item.authorLabel || "Front Desk"}
                    </span>
                    <span className="tabular-nums">{formatDateTime(item.createdAt)}</span>
                  </div>
                  <p className="mt-1 break-words">
                    {item.message.replace(/^\[Management Attention Request\]\s*/, "")}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        )}

        <ConfirmDialog
          open={escalateConfirmOpen}
          onClose={() => {
            setEscalateConfirmOpen(false);
            setEscalationLocalErrors({});
          }}
          onConfirm={handleConfirmEscalate}
          title="Formally escalate this complaint?"
          description="This records a formal Management escalation and queues escalation notifications for Management and any currently assigned active department."
          confirmLabel="Confirm Escalation"
          confirmVariant="danger"
          loading={busyAction === "escalate"}
        >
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
        </ConfirmDialog>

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
      </section>
    );
  }

  // ─── FRONT DESK: Request Management Attention (NOT Formal Escalation) ────
  async function handleAttentionSubmit(event) {
    event?.preventDefault?.();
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
      setAttentionModalOpen(false);
    } else if (!res?.hasFieldErrors) {
      setAttentionModalOpen(false);
    }
  }

  return (
    <section
      aria-label="Management Attention"
      className={
        embedded
          ? "space-y-3"
          : "rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3.5 shadow-[var(--shadow-xs)] space-y-3"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          className={
            embedded
              ? "text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]"
              : "text-[13px] font-semibold text-[var(--text-primary)]"
          }
        >
          Management Attention
        </h2>
        {isPendingAcknowledgement && <Badge tone="error">Formally Escalated</Badge>}
        {isAcknowledged && <Badge tone="sage">Escalation Acknowledged</Badge>}
      </div>

      {hasEscalation && (
        <div
          className={`rounded-lg border px-3 py-2.5 text-[13px] text-[var(--text-primary)] space-y-1 ${
            isPendingAcknowledgement
              ? "border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-bg)]/50"
              : "border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60"
          }`}
        >
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            {isPendingAcknowledgement
              ? "Formal escalation active (Management-managed)"
              : "Previous formal escalation acknowledged"}
          </p>
          <p className="leading-snug break-words">{complaint.escalationReason}</p>
          <p className="text-xs text-[var(--text-secondary)] tabular-nums">
            Escalated {formatDateTime(complaint.escalationRequestedAt)}
            {isAcknowledged
              ? ` · Acknowledged ${formatDateTime(complaint.escalationAcknowledgedAt)}`
              : ""}
          </p>
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={isBusy}
          onClick={() => {
            setAttentionLocalErrors({});
            setAttentionModalOpen(true);
          }}
        >
          Request Management Attention
        </Button>
      </div>

      {attentionHistory.length > 0 && (
        <div className="space-y-2 border-t border-[var(--border-hairline)] pt-3">
          <h3 className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
            Previous Attention Requests ({attentionHistory.length})
          </h3>
          <ol className="space-y-2">
            {attentionHistory.map((item) => (
              <li
                key={item.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 px-3.5 py-2.5 text-[13px] text-[var(--text-primary)]"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-tertiary)]">
                  <span className="font-medium text-[var(--text-secondary)]">
                    {item.authorLabel || "Front Desk"}
                  </span>
                  <span className="tabular-nums">{formatDateTime(item.createdAt)}</span>
                </div>
                <p className="mt-1 break-words">
                  {item.message.replace(/^\[Management Attention Request\]\s*/, "")}
                </p>
              </li>
            ))}
          </ol>
        </div>
      )}

      <Modal
        open={attentionModalOpen}
        onClose={
          busyAction === "request-attention"
            ? undefined
            : () => {
                setAttentionModalOpen(false);
                setAttentionLocalErrors({});
              }
        }
        title="Request Management attention"
        description="Flag this complaint for Management review. Requesting Management attention does not formally escalate the complaint."
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busyAction === "request-attention"}
              onClick={() => {
                setAttentionModalOpen(false);
                setAttentionLocalErrors({});
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="management-attention-form"
              variant="primary"
              loading={busyAction === "request-attention"}
              disabled={isBusy}
            >
              Send Request
            </Button>
          </>
        }
      >
        <form
          id="management-attention-form"
          onSubmit={handleAttentionSubmit}
          noValidate
          className="space-y-4"
        >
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
        </form>
      </Modal>
    </section>
  );
}
