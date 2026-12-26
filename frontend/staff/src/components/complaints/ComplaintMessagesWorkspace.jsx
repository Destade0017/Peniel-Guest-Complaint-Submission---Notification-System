import { useCallback, useEffect, useId, useRef, useState } from "react";
import { hasActiveOverlay, useDialogLifecycle } from "@shared/components/ui/index.js";
import { useComplaintMessages } from "../../hooks/useComplaintMessages.js";
import { ComplaintGuestCommunicationPanel } from "./ComplaintGuestCommunicationPanel.jsx";
import { InternalConversationPane } from "./InternalConversationPane.jsx";

function useIsMobileViewport() {
  const getMatches = () => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia("(max-width: 767px)").matches;
  };

  const [isMobile, setIsMobile] = useState(getMatches);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return undefined;
    }
    const mq = window.matchMedia("(max-width: 767px)");
    const handleChange = (event) => setIsMobile(event.matches);
    setIsMobile(mq.matches);
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", handleChange);
      return () => mq.removeEventListener("change", handleChange);
    }
    mq.addListener?.(handleChange);
    return () => mq.removeListener?.(handleChange);
  }, []);

  return isMobile;
}

function ComplaintMessagesWorkspaceInner({
  token,
  complaint,
  userRole,
  busyAction,
  commFieldErrors = {},
  bottomOffsetClass = "bottom-20 right-4 sm:bottom-5 sm:right-5",
  onSendGuestCommunication,
  onDismissAwaitingCommunication,
  onLogout,
}) {
  const canAccessGuestEmail = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
  const hasAwaitingFollowUp = Boolean(
    canAccessGuestEmail && complaint?.awaitingGuestCommunication
  );

  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("internal");
  const isMobile = useIsMobileViewport();

  const launcherRef = useRef(null);
  const closeBtnRef = useRef(null);
  const nonModalPanelRef = useRef(null);
  const internalTabRef = useRef(null);
  const guestEmailTabRef = useRef(null);
  const wasOpenRef = useRef(false);
  // Preserves Guest Email draft & content-bound idempotency snapshot across close/reopen on the same complaint
  const guestEmailDraftRef = useRef({
    complaintId: complaint?.id || null,
    subject: "",
    bodyText: "",
    pendingRequest: null,
  });

  const titleId = useId();
  const internalTabId = useId();
  const internalPanelId = useId();
  const guestEmailTabId = useId();
  const guestEmailPanelId = useId();

  const effectiveTab = canAccessGuestEmail ? activeTab : "internal";

  const internalMessages = useComplaintMessages({
    token,
    complaintId: complaint?.id,
    active: open && effectiveTab === "internal",
    onLogout,
  });

  const handleClose = useCallback(() => {
    setOpen(false);
  }, []);

  const handleToggle = useCallback(() => {
    setOpen((prev) => !prev);
  }, []);

  // Mobile (< 768px) uses the shared modal overlay stack (scroll lock, focus trap, Escape, restore)
  const mobileDialogRef = useDialogLifecycle(open && isMobile, handleClose);

  // Desktop & Tablet (>= 768px) remain non-modal: Escape closes workspace ONLY when no modal overlay is above it
  useEffect(() => {
    if (!open || isMobile) return undefined;

    function handleKeyDown(event) {
      if (event.key !== "Escape") return;
      if (event.defaultPrevented || hasActiveOverlay()) return;
      event.preventDefault();
      handleClose();
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, isMobile, handleClose]);

  // Focus management for non-modal desktop/tablet panel (mobile focus is handled by useDialogLifecycle)
  useEffect(() => {
    if (!isMobile) {
      if (open && !wasOpenRef.current) {
        closeBtnRef.current?.focus();
      } else if (!open && wasOpenRef.current) {
        const launcher = launcherRef.current;
        if (launcher && launcher.isConnected && typeof launcher.focus === "function") {
          launcher.focus();
        }
      }
    }
    wasOpenRef.current = open;
  }, [open, isMobile]);

  // Assign both refs safely so mobile uses useDialogLifecycle ref while desktop uses nonModalPanelRef
  const setPanelRef = useCallback(
    (node) => {
      nonModalPanelRef.current = node;
      mobileDialogRef.current = node;
    },
    [mobileDialogRef]
  );

  function handleTabKeyDown(event) {
    if (!canAccessGuestEmail) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const next = effectiveTab === "internal" ? "guest-email" : "internal";
      setActiveTab(next);
      if (next === "internal") {
        internalTabRef.current?.focus();
      } else {
        guestEmailTabRef.current?.focus();
      }
    }
  }

  return (
    <>
      {/* Fixed bottom-right Messages launcher */}
      <button
        ref={launcherRef}
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        aria-controls={open ? titleId : undefined}
        className={`fixed ${bottomOffsetClass} z-40 inline-flex min-h-11 items-center gap-2 rounded-full border border-transparent bg-[var(--brand-pine)] px-4 py-2.5 text-[14px] font-medium text-[var(--text-on-brand)] shadow-[var(--shadow-md)] transition-[background-color,transform] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:bg-[var(--brand-pine-hover)] active:scale-[0.98] motion-reduce:transition-none cursor-pointer`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.7}
          className="h-4.5 w-4.5 shrink-0"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3.75 5.25A2.25 2.25 0 0 1 6 3h8a2.25 2.25 0 0 1 2.25 2.25v6A2.25 2.25 0 0 1 14 13.5H8.5l-3.75 3v-3H6a2.25 2.25 0 0 1-2.25-2.25v-6Z"
          />
        </svg>
        <span>Messages</span>
        {hasAwaitingFollowUp && (
          <>
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--brand-brass-border)] ring-2 ring-[var(--brand-pine)]"
            />
            <span className="sr-only"> (guest follow-up needed)</span>
          </>
        )}
      </button>

      {/* Mobile backdrop scrim (< 768px only) */}
      {open && isMobile && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-[rgba(27,33,30,0.42)] animate-peniel-fade"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              handleClose();
            }
          }}
        />
      )}

      {/* Floating communication workspace — unmounted when closed to avoid duplicate/hidden DOM; Guest Email draft & idempotency preserved via guestEmailDraftRef */}
      {open && (
      <div
        ref={setPanelRef}
        id={titleId}
        role="dialog"
        aria-modal={isMobile ? "true" : undefined}
        aria-labelledby={`${titleId}-heading`}
        tabIndex={-1}
        className={[
          "z-40 flex flex-col overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-lg)] focus:outline-none",
          "animate-peniel-fade",
          isMobile
            ? "fixed inset-x-0 bottom-0 max-h-[min(88dvh,calc(100dvh-2rem))] rounded-t-[20px] pb-[env(safe-area-inset-bottom)]"
            : "fixed bottom-20 right-4 h-[min(600px,calc(100dvh-6.5rem))] w-[min(420px,calc(100vw-2rem))] rounded-[16px] lg:right-5 lg:w-[400px]",
        ].join(" ")}
      >
        {/* Header */}
        <div className="shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 pt-3.5 pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id={`${titleId}-heading`}
                  className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
                >
                  Messages
                </h2>
                {complaint?.reference && (
                  <span className="inline-flex items-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                    {complaint.reference}
                  </span>
                )}
              </div>
              {!canAccessGuestEmail && (
                <p className="mt-0.5 text-[12px] text-[var(--text-tertiary)]">
                  Internal Conversation
                </p>
              )}
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={handleClose}
              aria-label="Close messages"
              className="inline-flex min-h-11 min-w-11 shrink-0 -mr-1.5 -mt-1.5 items-center justify-center rounded-lg text-[var(--text-tertiary)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] motion-reduce:transition-none cursor-pointer"
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5">
                <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
              </svg>
            </button>
          </div>

          {canAccessGuestEmail && (
            <div
              role="tablist"
              aria-label="Message sections"
              onKeyDown={handleTabKeyDown}
              className="mt-3 grid grid-cols-2 gap-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1"
            >
              <button
                ref={internalTabRef}
                id={internalTabId}
                type="button"
                role="tab"
                aria-selected={effectiveTab === "internal"}
                aria-controls={internalPanelId}
                tabIndex={effectiveTab === "internal" ? 0 : -1}
                onClick={() => setActiveTab("internal")}
                className={[
                  "inline-flex min-h-11 items-center justify-center rounded-[8px] px-3 text-[13px] font-medium transition-[background-color,color,box-shadow] duration-[var(--duration-fast)] ease-[var(--ease-out)] motion-reduce:transition-none cursor-pointer",
                  effectiveTab === "internal"
                    ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                Internal Conversation
              </button>
              <button
                ref={guestEmailTabRef}
                id={guestEmailTabId}
                type="button"
                role="tab"
                aria-selected={effectiveTab === "guest-email"}
                aria-controls={guestEmailPanelId}
                tabIndex={effectiveTab === "guest-email" ? 0 : -1}
                onClick={() => setActiveTab("guest-email")}
                className={[
                  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[8px] px-3 text-[13px] font-medium transition-[background-color,color,box-shadow] duration-[var(--duration-fast)] ease-[var(--ease-out)] motion-reduce:transition-none cursor-pointer",
                  effectiveTab === "guest-email"
                    ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                <span>Guest Email</span>
                {hasAwaitingFollowUp && (
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full bg-[var(--brand-brass)]"
                  />
                )}
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-elevated)]">
          {/* Internal Conversation — independently scrollable history with pinned composer */}
          <div
            id={internalPanelId}
            role={canAccessGuestEmail ? "tabpanel" : undefined}
            aria-labelledby={canAccessGuestEmail ? internalTabId : undefined}
            hidden={effectiveTab !== "internal"}
            className={effectiveTab === "internal" ? "flex min-h-0 flex-1 flex-col" : ""}
          >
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
              onSend={internalMessages.sendMessage}
              onRetryInitial={internalMessages.retryInitial}
            />
          </div>

          {/* Guest Email — mounted strictly for MANAGEMENT and FRONT_DESK only; kept mounted across tab switches to preserve drafts & idempotency */}
          {canAccessGuestEmail && (
            <div
              id={guestEmailPanelId}
              role="tabpanel"
              aria-labelledby={guestEmailTabId}
              hidden={effectiveTab !== "guest-email"}
              className="flex-1 overflow-y-auto overscroll-contain px-4 py-4"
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
        </div>
      </div>
      )}
    </>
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
