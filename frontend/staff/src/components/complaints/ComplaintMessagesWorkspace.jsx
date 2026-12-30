import { useEffect, useId, useRef, useState } from "react";
import { hasActiveOverlay } from "@shared/components/ui/index.js";
import { useComplaintMessages } from "../../hooks/useComplaintMessages.js";
import { useToast } from "../toast/index.js";
import { ComplaintGuestCommunicationPanel } from "./ComplaintGuestCommunicationPanel.jsx";
import { InternalConversationPane } from "./InternalConversationPane.jsx";

const DRAWER_CLOSE_MS = 200;

function ChatBubbleIcon({ className = "h-4 w-4 shrink-0" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      className={className}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.75 5.75A2 2 0 0 1 5.75 3.75h8.5a2 2 0 0 1 2 2v6.5a2 2 0 0 1-2 2H8.6L5 17v-2.75H5.75a2 2 0 0 1-2-2v-6.5Z"
      />
      <path strokeLinecap="round" d="M6.75 8h6.5M6.75 10.75h4" />
    </svg>
  );
}

function CloseIcon({ className = "h-4 w-4 shrink-0" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="currentColor"
      className={className}
    >
      <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
    </svg>
  );
}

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

function useIsMobileChatViewport() {
  const compute = () => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia("(max-width: 639px)").matches;
  };

  const [isMobile, setIsMobile] = useState(compute);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return undefined;
    }
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => setIsMobile(mq.matches);
    sync();

    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", sync);
      return () => mq.removeEventListener("change", sync);
    }
    mq.addListener?.(sync);
    return () => mq.removeListener?.(sync);
  }, []);

  return isMobile;
}

function ComplaintMessagesWorkspaceInner({
  token,
  complaint,
  userRole,
  busyAction,
  commFieldErrors = {},
  hasMobileStickyBar = false,
  onSendGuestCommunication,
  onDismissAwaitingCommunication,
  onLogout,
}) {
  const toast = useToast();
  const isMobile = useIsMobileChatViewport();
  const canAccessGuestEmail = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
  const hasAwaitingFollowUp = Boolean(
    canAccessGuestEmail && complaint?.awaitingGuestCommunication
  );
  const communicationsCount =
    canAccessGuestEmail && Array.isArray(complaint?.communications)
      ? complaint.communications.length
      : 0;

  const [isOpen, setIsOpen] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [isEntered, setIsEntered] = useState(false);
  const [activeTab, setActiveTab] = useState("internal");

  const launcherRef = useRef(null);
  const closeBtnRef = useRef(null);
  const internalTabRef = useRef(null);
  const guestEmailTabRef = useRef(null);
  const closeTimerRef = useRef(null);
  const enterRafRef = useRef(null);
  const wasOpenRef = useRef(false);
  const savedOverflowRef = useRef(null);

  // Preserves Guest Email draft & content-bound idempotency snapshot across tab switches & open/close on the same complaint
  const guestEmailDraftRef = useRef({
    complaintId: complaint?.id || null,
    subject: "",
    bodyText: "",
    pendingRequest: null,
  });

  const baseId = useId();
  const drawerId = `${baseId}-messages-drawer`;
  const drawerTitleId = `${baseId}-messages-title`;
  const internalTabId = `${baseId}-tab-internal`;
  const internalPanelId = `${baseId}-panel-internal`;
  const guestEmailTabId = `${baseId}-tab-guest-email`;
  const guestEmailPanelId = `${baseId}-panel-guest-email`;

  const effectiveTab = canAccessGuestEmail ? activeTab : "internal";

  const internalMessages = useComplaintMessages({
    token,
    complaintId: complaint?.id,
    active: Boolean(isOpen && effectiveTab === "internal"),
    onLogout,
  });

  function clearTimers() {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (enterRafRef.current !== null && typeof window !== "undefined") {
      if (typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(enterRafRef.current);
      } else {
        clearTimeout(enterRafRef.current);
      }
      enterRafRef.current = null;
    }
  }

  function openDrawer() {
    clearTimers();
    setIsMounted(true);
    setIsOpen(true);
  }

  function closeDrawer() {
    setIsOpen(false);
  }

  // Handle mount/enter/exit transitions and focus movement
  useEffect(() => {
    clearTimers();

    if (isOpen) {
      wasOpenRef.current = true;
      setIsMounted(true);

      const triggerEnter = () => setIsEntered(true);
      if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
        enterRafRef.current = window.requestAnimationFrame(() => {
          enterRafRef.current = null;
          triggerEnter();
        });
      } else {
        enterRafRef.current = setTimeout(() => {
          enterRafRef.current = null;
          triggerEnter();
        }, 0);
      }

      closeBtnRef.current?.focus();
    } else {
      setIsEntered(false);
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        launcherRef.current?.focus();
      }
      if (isMounted) {
        closeTimerRef.current = setTimeout(() => {
          closeTimerRef.current = null;
          setIsMounted(false);
        }, DRAWER_CLOSE_MS);
      }
    }

    return clearTimers;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Focus close button once panel finishes mounting on open
  useEffect(() => {
    if (isOpen && isMounted) {
      closeBtnRef.current?.focus();
    }
  }, [isOpen, isMounted]);

  // Mobile-only body scroll lock while chat drawer is open
  useEffect(() => {
    if (typeof document === "undefined") return undefined;

    if (isOpen && isMobile) {
      if (savedOverflowRef.current === null) {
        savedOverflowRef.current = document.body.style.overflow;
      }
      document.body.style.overflow = "hidden";

      return () => {
        if (savedOverflowRef.current !== null) {
          document.body.style.overflow = savedOverflowRef.current;
          savedOverflowRef.current = null;
        }
      };
    }

    if (savedOverflowRef.current !== null) {
      document.body.style.overflow = savedOverflowRef.current;
      savedOverflowRef.current = null;
    }

    return undefined;
  }, [isOpen, isMobile]);

  // Escape closes drawer only when no modal/confirm overlay sits above it
  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return undefined;

    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;
      if (hasActiveOverlay()) return;
      event.preventDefault();
      closeDrawer();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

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

  const launcherBottomClass = hasMobileStickyBar
    ? "bottom-[8.5rem] sm:bottom-[4.75rem] md:bottom-5"
    : "bottom-[4.75rem] sm:bottom-5";

  return (
    <>
      {/* Floating Messages Launcher */}
      {!isOpen && (
        <button
          ref={launcherRef}
          type="button"
          onClick={openDrawer}
          aria-expanded={isOpen}
          aria-controls={drawerId}
          aria-haspopup="dialog"
          className={`fixed right-3.5 sm:right-5 z-[35] ${launcherBottomClass} inline-flex min-h-11 items-center gap-2 rounded-full border border-white/10 bg-[var(--brand-pine)] px-4 py-2.5 text-[13px] font-semibold text-[var(--text-on-brand)] shadow-[var(--shadow-lg)] transition-[background-color,box-shadow,transform] duration-[var(--duration-fast)] hover:bg-[var(--brand-pine-hover)] active:bg-[var(--brand-pine-active)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)] motion-reduce:transition-none cursor-pointer`}
        >
          <ChatBubbleIcon className="h-4 w-4 shrink-0" />
          <span>Messages</span>
          {hasAwaitingFollowUp && (
            <>
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full bg-[var(--staff-external-border-accent)] ring-2 ring-[var(--brand-pine)]"
              />
              <span className="sr-only"> (guest follow-up needed)</span>
            </>
          )}
        </button>
      )}

      {/* Side Chat Drawer */}
      {isMounted && (
        <>
          {/* Mobile-only opaque-tinted scrim (no backdrop blur) */}
          <div
            aria-hidden="true"
            onClick={closeDrawer}
            className={[
              "fixed inset-0 z-40 bg-[rgba(20,24,31,0.38)] transition-opacity duration-[200ms] motion-reduce:transition-none sm:hidden",
              isEntered ? "opacity-100" : "pointer-events-none opacity-0",
            ].join(" ")}
          />

          <div
            id={drawerId}
            role={isOpen ? "dialog" : undefined}
            aria-labelledby={isOpen ? drawerTitleId : undefined}
            aria-modal={isOpen && isMobile ? "true" : undefined}
            aria-hidden={!isOpen || undefined}
            className={[
              "fixed z-[45] flex flex-col overflow-hidden bg-[var(--bg-elevated)] shadow-[var(--shadow-lg)] transition-[transform,opacity] duration-[200ms] ease-[var(--ease-drawer)] motion-reduce:transition-none",
              // Mobile: near-full-screen bottom-aligned sheet
              "inset-x-0 bottom-0 h-[calc(100dvh-2.5rem)] max-h-[calc(100dvh-2.5rem)] rounded-t-[16px] border-t border-[var(--border-hairline)] pb-[env(safe-area-inset-bottom)]",
              // Desktop & Tablet: compact right-side drawer keeping complaint details visible
              "sm:inset-x-auto sm:right-0 sm:bottom-4 sm:w-[390px] lg:w-[420px] sm:max-w-[calc(100vw-2rem)] sm:h-[min(620px,calc(100dvh-5rem))] sm:max-h-[calc(100dvh-5rem)] sm:rounded-l-[16px] sm:rounded-tr-none sm:border sm:border-r-0 sm:border-[var(--border-hairline)] sm:pb-0",
              isEntered
                ? "translate-y-0 opacity-100 sm:translate-x-0 sm:translate-y-0"
                : "pointer-events-none translate-y-full opacity-0 sm:translate-x-full sm:translate-y-0",
            ].join(" ")}
          >
            {/* Drawer Header */}
            <div className="shrink-0 flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[var(--brand-pine-tint)] text-[var(--brand-pine)]"
                >
                  <ChatBubbleIcon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <h2
                    id={drawerTitleId}
                    className="text-[15px] font-semibold leading-tight tracking-[-0.015em] text-[var(--text-primary)]"
                  >
                    Messages
                  </h2>
                  {complaint?.reference && (
                    <p className="truncate font-mono text-[12px] font-medium leading-tight text-[var(--text-tertiary)]">
                      {complaint.reference}
                    </p>
                  )}
                </div>
              </div>

              <button
                ref={closeBtnRef}
                type="button"
                onClick={closeDrawer}
                aria-label="Close messages"
                className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-muted-surface)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)] cursor-pointer"
              >
                <CloseIcon className="h-5 w-5" />
              </button>
            </div>

            {/* Role-Aware Channel Switcher */}
            <div className="shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 px-4 py-2.5">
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
                      "inline-flex min-h-9 items-center gap-1.5 rounded-[9px] border px-2.5 py-1.5 text-[12.5px] transition-colors duration-[var(--duration-fast)] motion-reduce:transition-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2",
                      effectiveTab === "internal"
                        ? "border-[var(--staff-internal-border-accent)] bg-[var(--staff-internal-bg)] font-semibold text-[var(--staff-internal-text)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-medium text-[var(--text-secondary)] hover:border-[var(--staff-internal-border)] hover:bg-[var(--staff-internal-bg)]/50 hover:text-[var(--staff-internal-text)]",
                    ].join(" ")}
                  >
                    <LockIcon />
                    <span>Internal Conversation</span>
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
                      "inline-flex min-h-9 items-center gap-1.5 rounded-[9px] border px-2.5 py-1.5 text-[12.5px] transition-colors duration-[var(--duration-fast)] motion-reduce:transition-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2",
                      effectiveTab === "guest-email"
                        ? "border-[var(--staff-external-border-accent)] bg-[var(--staff-external-bg)] font-semibold text-[var(--staff-external-text)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-medium text-[var(--text-secondary)] hover:border-[var(--staff-external-border)] hover:bg-[var(--staff-external-bg)]/50 hover:text-[var(--staff-external-text)]",
                    ].join(" ")}
                  >
                    <MailIcon />
                    <span>Guest Email</span>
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
                <div className="inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--staff-internal-border)] bg-[var(--staff-internal-bg)] px-2.5 py-1.5 text-[12px] font-semibold text-[var(--staff-internal-text)]">
                  <LockIcon />
                  <span>Internal Conversation &middot; Staff Only</span>
                </div>
              )}
            </div>

            {/* Scrollable Body */}
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {/* Internal Conversation Panel (loads immediately when drawer opens on Internal tab) */}
              <div
                id={internalPanelId}
                role={canAccessGuestEmail ? "tabpanel" : undefined}
                aria-labelledby={canAccessGuestEmail ? internalTabId : undefined}
                hidden={effectiveTab !== "internal"}
                className={effectiveTab === "internal" ? "flex min-h-0 flex-1 flex-col" : "hidden"}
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
                  onSend={handleSendInternalMessage}
                  onRetryInitial={internalMessages.retryInitial}
                />
              </div>

              {/* Guest Email Panel — mounted strictly for MANAGEMENT and FRONT_DESK only */}
              {canAccessGuestEmail && (
                <div
                  id={guestEmailPanelId}
                  role="tabpanel"
                  aria-labelledby={guestEmailTabId}
                  hidden={effectiveTab !== "guest-email"}
                  className={
                    effectiveTab === "guest-email"
                      ? "min-h-0 flex-1 overflow-y-auto overscroll-contain p-4"
                      : "hidden"
                  }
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
        </>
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
