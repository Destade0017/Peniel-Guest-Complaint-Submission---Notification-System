import { useRef, useState } from "react";
import {
  Button,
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

export function getManagementAttentionRequests(complaint) {
  if (!Array.isArray(complaint?.updates)) return [];
  return complaint.updates.filter(
    (u) =>
      u?.authorRole === "FRONT_DESK" &&
      typeof u?.message === "string" &&
      u.message.startsWith("[Management Attention Request]")
  );
}

export function hasManagementAttentionRequests(complaint) {
  return getManagementAttentionRequests(complaint).length > 0;
}

export function ManagementAttentionPanel({
  complaint,
  userRole,
  busyAction,
  attentionFieldErrors = {},
  embedded = false,
  onRequestManagementAttention,
}) {
  const isManagement = userRole === "MANAGEMENT";
  const isFrontDesk = userRole === "FRONT_DESK";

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
  const attentionHistory = getManagementAttentionRequests(complaint);

  const sectionShellClass = embedded
    ? "space-y-3"
    : "rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3.5 shadow-[var(--shadow-xs)] space-y-3";
  const headingClass = embedded
    ? "text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]"
    : "text-[13px] font-semibold text-[var(--text-primary)]";

  // ─── MANAGEMENT: View Front Desk Attention Requests (read-only) ───────────
  if (isManagement) {
    if (attentionHistory.length === 0) {
      return null;
    }

    return (
      <section aria-label="Management Attention" className={sectionShellClass}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={headingClass}>Management Attention</h2>
        </div>

        <div className="space-y-2">
          <h3 className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
            Front Desk Attention Requests ({attentionHistory.length})
          </h3>
          <ol className="space-y-2">
            {attentionHistory.map((item) => (
              <li
                key={item.id}
                className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 px-3 py-2.5 text-[13px] text-[var(--text-primary)]"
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
      </section>
    );
  }

  // ─── FRONT DESK: Request Management Attention ─────────────────────────────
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
    <section aria-label="Management Attention" className={sectionShellClass}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={headingClass}>Management Attention</h2>
      </div>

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
                className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 px-3 py-2.5 text-[13px] text-[var(--text-primary)]"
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
        description="Flag this complaint for Management review and intervention. This does not change the complaint status or priority."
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
            error={attentionLocalErrors.reason || attentionFieldErrors.reason}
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
