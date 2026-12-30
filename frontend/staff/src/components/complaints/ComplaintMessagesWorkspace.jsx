import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@shared/components/ui/index.js";
import { useComplaintMessages } from "../../hooks/useComplaintMessages.js";
import { useToast } from "../toast/index.js";
import { ComplaintGuestCommunicationPanel } from "./ComplaintGuestCommunicationPanel.jsx";
import { InternalConversationPane } from "./InternalConversationPane.jsx";

function LockIcon({ className = "h-3.5 w-3.5 shrink-0" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      className={className}
    >
      <rect x="4.5" y="9" width="11" height="7.5" rx="1.75" />
      <path strokeLinecap="round" d="M7 9V6.75a3 3 0 0 1 6 0V9" />
    </svg>
  );
}

function MailIcon({ className = "h-3.5 w-3.5 shrink-0" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      className={className}
    >
      <rect x="2.75" y="4.5" width="14.5" height="11" rx="2" />
      <path strokeLinecap="round" strokeLinejoin="round" d="m3.5 5.75 6.5 4.75 6.5-4.75" />
    </svg>
  );
}

function ComplaintMessagesWorkspaceInner({
  token,
  complaint,
  userRole,
  busyAction,
  commFieldErrors = {},
  visible = true,
  autoActivateOnVisible = false,
  standalone = false,
  onSendGuestCommunication,
  onDismissAwaitingCommunication,
  onLogout,
}) {
  const toast = useToast();
  const canAccessGuestEmail = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
  const hasAwaitingFollowUp = Boolean(
    canAccessGuestEmail && complaint?.awaitingGuestCommunication
  );
  const communicationsCount =
    canAccessGuestEmail && Array.isArray(complaint?.communications)
      ? complaint.communications.length
      : 0;

  const [activeTab, setActiveTab] = useState("internal");
  const [internalActivated, setInternalActivated] = useState(false);

  const internalTabRef = useRef(null);
  const guestEmailTabRef = useRef(null);
  // Preserves Guest Email draft & content-bound idempotency snapshot across tab switches on the same complaint
  const guestEmailDraftRef = useRef({
    complaintId: complaint?.id || null,
    subject: "",
    bodyText: "",
    pendingRequest: null,
  });

  const baseId = useId();
  const internalTabId = `${baseId}-tab-internal`;
  const internalPanelId = `${baseId}-panel-internal`;
  const guestEmailTabId = `${baseId}-tab-guest-email`;
  const guestEmailPanelId = `${baseId}-panel-guest-email`;

  const effectiveTab = canAccessGuestEmail ? activeTab : "internal";

  useEffect(() => {
    if (autoActivateOnVisible && visible && effectiveTab === "internal") {
      setInternalActivated(true);
    }
  }, [autoActivateOnVisible, visible, effectiveTab]);

  const internalMessages = useComplaintMessages({
    token,
    complaintId: complaint?.id,
    active: Boolean(visible && effectiveTab === "internal" && internalActivated),
    onLogout,
  });

  async function handleSendInternalMessage() {
    const res = await internalMessages.sendMessage();
    if (res?.ok) {
      if (res.duplicate) {
        toast.info("Internal message was already recorded.");
      } else {
        toast.success("Internal message sent.");
      }
    }
    return res;
  }

  function handleSelectInternal() {
    setActiveTab("internal");
    setInternalActivated(true);
  }

  function handleSelectGuestEmail() {
    setActiveTab("guest-email");
  }

  function handleTabKeyDown(event) {
    if (!canAccessGuestEmail) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      if (effectiveTab === "internal") {
        handleSelectGuestEmail();
        guestEmailTabRef.current?.focus();
      } else {
        handleSelectInternal();
        internalTabRef.current?.focus();
      }
    }
  }

  return (
    <section
      aria-label="Communications"
      className={
        standalone
          ? "space-y-3"
          : "space-y-3 border-t border-[var(--border-hairline)] pt-5"
      }
    >
      {/* Inline Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">
          Communications
        </h2>
        <span className="hidden text-[11.5px] text-[var(--text-tertiary)] sm:inline">
          Safety boundary active
        </span>
      </div>

      {/* Role-aware Channel Switcher (MANAGEMENT & FRONT_DESK) */}
      {canAccessGuestEmail ? (
        <div
          role="tablist"
          aria-label="Message sections"
          onKeyDown={handleTabKeyDown}
          className="flex flex-wrap items-center gap-2"
        >
          <button
            ref={internalTabRef}
            id={internalTabId}
            type="button"
            role="tab"
            aria-selected={effectiveTab === "internal"}
            aria-controls={internalPanelId}
            tabIndex={effectiveTab === "internal" ? 0 : -1}
            onClick={handleSelectInternal}
            className={[
              "inline-flex min-h-9 items-center gap-1.5 rounded-[9px] border px-3 py-1.5 text-[12.5px] transition-colors duration-[var(--duration-fast)] motion-reduce:transition-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2",
              effectiveTab === "internal"
                ? "border-[var(--staff-internal-border-accent)] bg-[var(--staff-internal-bg)] font-semibold text-[var(--staff-internal-text)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-medium text-[var(--text-secondary)] hover:border-[var(--staff-internal-border)] hover:bg-[var(--staff-internal-bg)]/50 hover:text-[var(--staff-internal-text)]",
            ].join(" ")}
          >
            <LockIcon />
            <span>Internal Conversation</span>
            <span className="hidden text-[11px] font-normal opacity-80 sm:inline">
              &middot; Staff Only
            </span>
          </button>

          <button
            ref={guestEmailTabRef}
            id={guestEmailTabId}
            type="button"
            role="tab"
            aria-selected={effectiveTab === "guest-email"}
            aria-controls={guestEmailPanelId}
            tabIndex={effectiveTab === "guest-email" ? 0 : -1}
            onClick={handleSelectGuestEmail}
            className={[
              "inline-flex min-h-9 items-center gap-1.5 rounded-[9px] border px-3 py-1.5 text-[12.5px] transition-colors duration-[var(--duration-fast)] motion-reduce:transition-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2",
              effectiveTab === "guest-email"
                ? "border-[var(--staff-external-border-accent)] bg-[var(--staff-external-bg)] font-semibold text-[var(--staff-external-text)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-medium text-[var(--text-secondary)] hover:border-[var(--staff-external-border)] hover:bg-[var(--staff-external-bg)]/50 hover:text-[var(--staff-external-text)]",
            ].join(" ")}
          >
            <MailIcon />
            <span>Guest Email</span>
            <span className="hidden text-[11px] font-normal opacity-80 sm:inline">
              &middot; External
            </span>
            <span className="text-[11px] font-normal opacity-80 tabular-nums">
              ({communicationsCount})
            </span>
            {hasAwaitingFollowUp && (
              <>
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full bg-[var(--staff-external-border-accent)]"
                />
                <span className="sr-only"> (guest follow-up needed)</span>
              </>
            )}
          </button>
        </div>
      ) : (
        <div className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--staff-internal-border)] bg-[var(--staff-internal-bg)] px-3 py-1.5 text-[12px] font-semibold text-[var(--staff-internal-text)]">
          <LockIcon />
          <span>Internal Conversation &middot; Staff Only</span>
        </div>
      )}

      {/* Internal Conversation Panel (lazy-loaded on explicit activation; polling gated by visible + active tab) */}
      <div
        id={internalPanelId}
        role={canAccessGuestEmail ? "tabpanel" : undefined}
        aria-labelledby={canAccessGuestEmail ? internalTabId : undefined}
        hidden={effectiveTab !== "internal"}
      >
        {!internalActivated ? (
          <div className="rounded-[12px] border border-[var(--staff-internal-border)] border-l-[3px] border-l-[var(--staff-internal-border-accent)] bg-[var(--staff-internal-bg)] px-4 py-4 space-y-3">
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--staff-internal-text)]">
                <LockIcon />
                <span>INTERNAL CONVERSATION · STAFF ONLY</span>
              </p>
              <p className="text-[13px] leading-relaxed text-[var(--staff-internal-text-strong)]/90">
                Visible only to authorised Peniel staff. Load the conversation to view messages,
                send internal updates, and receive live refreshes while this channel is active.
              </p>
            </div>
            <Button
              type="button"
              variant="internal"
              size="sm"
              onClick={() => setInternalActivated(true)}
            >
              Load Internal Conversation
            </Button>
          </div>
        ) : (
          <div className="flex max-h-[460px] min-h-[280px] flex-col overflow-hidden rounded-[12px] border border-[var(--staff-internal-border)] bg-[var(--bg-elevated)]">
            <InternalConversationPane
              key={`internal-pane-${complaint?.id || "none"}`}
              complaintId={complaint?.id}
              messages={internalMessages.messages}
              hasLoadedInitial={internalMessages.hasLoadedInitial}
              loadingInitial={internalMessages.loadingInitial}
              loadingOlder={internalMessages.loadingOlder}
              sending={internalMessages.sending}
              loadError={internalMessages.loadError}
              sendError={internalMessages.sendError}
              pollError={internalMessages.pollError}
              accessLost={internalMessages.accessLost}
              hasOlder={internalMessages.hasOlder}
              permissions={internalMessages.permissions}
              draft={internalMessages.draft}
              fieldError={internalMessages.fieldError}
              prependCount={internalMessages.prependCount}
              onDraftChange={internalMessages.setDraft}
              onLoadOlder={internalMessages.loadOlder}
              onSend={handleSendInternalMessage}
              onRetryInitial={internalMessages.retryInitial}
            />
          </div>
        )}
      </div>

      {/* Guest Email Panel — mounted strictly for MANAGEMENT and FRONT_DESK only */}
      {canAccessGuestEmail && (
        <div
          id={guestEmailPanelId}
          role="tabpanel"
          aria-labelledby={guestEmailTabId}
          hidden={effectiveTab !== "guest-email"}
          className="rounded-[12px] border border-[var(--staff-external-border)] bg-[var(--bg-elevated)] p-4"
        >
          <ComplaintGuestCommunicationPanel
            key={`guest-comm-panel-${complaint?.id || "none"}`}
            embedded
            draftStoreRef={guestEmailDraftRef}
            complaint={complaint}
            userRole={userRole}
            busyAction={busyAction}
            commFieldErrors={commFieldErrors}
            onSendGuestCommunication={onSendGuestCommunication}
            onDismissAwaitingCommunication={onDismissAwaitingCommunication}
          />
        </div>
      )}
    </section>
  );
}

export function ComplaintMessagesWorkspace(props) {
  return (
    <ComplaintMessagesWorkspaceInner
      key={props.complaint?.id || "no-complaint"}
      {...props}
    />
  );
}
