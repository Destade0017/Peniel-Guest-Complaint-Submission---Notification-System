import { useEffect, useLayoutEffect, useRef } from "react";
import { Alert, Button, Skeleton } from "@shared/components/ui/index.js";
import { MESSAGE_MAX_LENGTH } from "../../hooks/useComplaintMessages.js";
import { formatDepartmentLabel } from "../../pages/StaffDashboardPage.jsx";

const ROLE_LABELS = Object.freeze({
  MANAGEMENT: "Management",
  FRONT_DESK: "Front Desk",
  DEPARTMENT: "Department",
});

function formatRoleAttribution(message) {
  if (message.authorRole === "DEPARTMENT" && message.authorDepartmentKey) {
    return formatDepartmentLabel(message.authorDepartmentKey);
  }
  return ROLE_LABELS[message.authorRole] || message.authorRole || "Staff";
}

function formatMessageTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

function formatDateHeading(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(d, now)) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return "Yesterday";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function getDateKey(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function getReadOnlyMessage(reason) {
  if (reason === "COMPLAINT_CLOSED") {
    return "This complaint is closed. Conversation history is read-only.";
  }
  if (reason === "LEGACY_NO_ASSIGNMENT_PERIOD") {
    return "Messaging is unavailable until Management assigns or reassigns this complaint.";
  }
  if (reason === "ACCESS_LOST") {
    return "You no longer have access to this conversation.";
  }
  return "You cannot post messages in this conversation.";
}

function InternalConversationPaneInner({
  messages,
  hasLoadedInitial,
  loadingInitial,
  loadingOlder,
  sending,
  loadError,
  sendError,
  pollError,
  accessLost,
  hasOlder,
  permissions,
  draft,
  fieldError,
  prependCount,
  onDraftChange,
  onLoadOlder,
  onSend,
  onRetryInitial,
}) {
  const scrollRef = useRef(null);
  const prevScrollHeightRef = useRef(0);
  const lastPrependCountRef = useRef(0);
  const lastMessageIdRef = useRef(null);
  const didInitialScrollRef = useRef(false);

  // Preserve viewport position when older history is prepended
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    if (prependCount > lastPrependCountRef.current) {
      const delta = el.scrollHeight - prevScrollHeightRef.current;
      if (delta > 0) {
        el.scrollTop += delta;
      }
      lastPrependCountRef.current = prependCount;
      return;
    }

    const latestId = messages.length > 0 ? messages[messages.length - 1].id : null;
    if (!didInitialScrollRef.current && hasLoadedInitial && messages.length > 0) {
      el.scrollTop = el.scrollHeight;
      didInitialScrollRef.current = true;
      lastMessageIdRef.current = latestId;
      return;
    }

    if (latestId && latestId !== lastMessageIdRef.current) {
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      const latest = messages[messages.length - 1];
      if (distanceFromBottom < 120 || latest?.isOwnAccount) {
        el.scrollTop = el.scrollHeight;
      }
      lastMessageIdRef.current = latestId;
    }
  }, [messages, hasLoadedInitial, prependCount]);

  // Reset scroll tracker if access lost clears messages
  useEffect(() => {
    if (messages.length === 0) {
      didInitialScrollRef.current = false;
      lastMessageIdRef.current = null;
      if (prependCount === 0) {
        lastPrependCountRef.current = 0;
        prevScrollHeightRef.current = 0;
      }
    }
  }, [messages.length, prependCount]);

  async function handleLoadOlderClick() {
    if (scrollRef.current) {
      prevScrollHeightRef.current = scrollRef.current.scrollHeight;
    }
    await onLoadOlder();
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (sending || !permissions.canPost || accessLost) return;
    onSend();
  }

  function handleKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent?.isComposing) {
      event.preventDefault();
      if (!sending && permissions.canPost && !accessLost && draft.trim().length > 0) {
        onSend();
      }
    }
  }

  const trimmedLength = draft.trim().length;
  const charCount = draft.length;
  const showCharCounter = charCount >= MESSAGE_MAX_LENGTH - 200;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Subtle privacy banner */}
      <div className="shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 px-4 py-1.5">
        <p className="text-[11px] font-medium text-[var(--text-tertiary)]">
          Staff only · Never shown to guest
        </p>
      </div>

      {/* Scrollable message history */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-3"
        aria-label="Internal conversation messages"
        aria-live="polite"
        aria-relevant="additions"
      >
        {loadingInitial && !hasLoadedInitial && (
          <div className="space-y-3" role="status" aria-label="Loading conversation">
            <div className="max-w-[75%] space-y-1.5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-12 w-full rounded-2xl" />
            </div>
            <div className="ml-auto max-w-[70%] space-y-1.5">
              <Skeleton className="ml-auto h-3 w-20" />
              <Skeleton className="h-10 w-full rounded-2xl" />
            </div>
            <div className="max-w-[65%] space-y-1.5">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-10 w-full rounded-2xl" />
            </div>
          </div>
        )}

        {accessLost && (
          <Alert tone="warning" title="Conversation unavailable">
            {loadError || "You no longer have access to this conversation."}
          </Alert>
        )}

        {!accessLost && !hasLoadedInitial && !loadingInitial && loadError && (
          <Alert
            tone="error"
            title="Could not load conversation"
            action={
              <Button variant="secondary" size="sm" onClick={onRetryInitial}>
                Retry
              </Button>
            }
          >
            {loadError}
          </Alert>
        )}

        {!accessLost && hasLoadedInitial && (
          <>
            {hasOlder && (
              <div className="flex justify-center pb-1">
                <Button
                  variant="secondary"
                  size="sm"
                  loading={loadingOlder}
                  disabled={loadingOlder}
                  onClick={handleLoadOlderClick}
                >
                  Load earlier messages
                </Button>
              </div>
            )}

            {pollError && (
              <p
                role="status"
                className="rounded-lg border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-bg)] px-3 py-2 text-[12px] text-[var(--semantic-warning-text)]"
              >
                {pollError}
              </p>
            )}

            {messages.length === 0 ? (
              <div className="flex min-h-[180px] flex-col items-center justify-center px-4 py-8 text-center">
                <p className="text-[14px] font-medium text-[var(--text-primary)]">
                  No messages yet
                </p>
                <p className="mt-1 text-[12px] text-[var(--text-tertiary)]">
                  {permissions.canPost
                    ? "Start the internal conversation about this complaint."
                    : "No messages have been recorded for this complaint."}
                </p>
              </div>
            ) : (
              <ol className="space-y-3">
                {messages.map((msg, idx) => {
                  const prevMsg = idx > 0 ? messages[idx - 1] : null;
                  const showDateDivider =
                    !prevMsg || getDateKey(prevMsg.createdAt) !== getDateKey(msg.createdAt);
                  const isOwn = Boolean(msg.isOwnAccount);

                  return (
                    <li key={msg.id} className="space-y-2.5">
                      {showDateDivider && (
                        <div className="flex items-center justify-center py-1">
                          <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-tertiary)]">
                            {formatDateHeading(msg.createdAt)}
                          </span>
                        </div>
                      )}

                      <div className={`flex flex-col ${isOwn ? "items-end" : "items-start"}`}>
                        <div
                          className={`mb-1 flex flex-wrap items-center gap-1.5 px-1 text-[11px] text-[var(--text-tertiary)] ${
                            isOwn ? "justify-end" : "justify-start"
                          }`}
                        >
                          <span className="font-medium text-[var(--text-secondary)]">
                            {isOwn ? "You" : msg.authorLabel || formatRoleAttribution(msg)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatRoleAttribution(msg)}</span>
                        </div>

                        <div
                          className={[
                            "max-w-[85%] rounded-2xl px-3.5 py-2 text-[14px] leading-relaxed whitespace-pre-wrap break-words",
                            isOwn
                              ? "rounded-br-sm bg-[var(--brand-pine)] text-[var(--text-on-brand)]"
                              : "rounded-bl-sm border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)]",
                          ].join(" ")}
                        >
                          {msg.body}
                        </div>

                        <span className="mt-1 px-1 text-[11px] text-[var(--text-tertiary)] tabular-nums">
                          {formatMessageTime(msg.createdAt)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </>
        )}
      </div>

      {/* Bottom sticky composer or read-only bar (omitted completely on access loss or initial load error) */}
      {!accessLost && (hasLoadedInitial || loadingInitial) && (
      <div className="shrink-0 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3">
        {hasLoadedInitial && !permissions.canPost ? (
          <p
            role="status"
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 text-center text-[12px] text-[var(--text-secondary)]"
          >
            {getReadOnlyMessage(permissions.readOnlyReason)}
          </p>
        ) : !hasLoadedInitial ? (
          <div className="h-9" aria-hidden="true" />
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-2">
            {sendError && (
              <p
                role="alert"
                className="rounded-lg border border-[var(--semantic-error-border)] bg-[var(--semantic-error-bg)] px-3 py-2 text-[12px] text-[var(--semantic-error-text)]"
              >
                {sendError}
              </p>
            )}

            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <label htmlFor="internal-message-input" className="sr-only">
                  Internal message
                </label>
                <textarea
                  id="internal-message-input"
                  rows={2}
                  value={draft}
                  disabled={sending}
                  maxLength={MESSAGE_MAX_LENGTH + 50}
                  onChange={(e) => onDraftChange(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Write an internal message..."
                  aria-invalid={Boolean(fieldError) || undefined}
                  aria-describedby={fieldError ? "internal-message-error" : undefined}
                  className={[
                    "block w-full resize-none rounded-[12px] border bg-[var(--bg-elevated)] px-3 py-2 text-[14px] leading-snug text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] transition-colors duration-[var(--duration-fast)] focus:outline-none focus-visible:border-[var(--border-focus)] focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]/20 disabled:bg-[var(--bg-subtle)] disabled:text-[var(--text-disabled)]",
                    fieldError
                      ? "border-[var(--semantic-error-solid)]"
                      : "border-[var(--border-control)] hover:border-[var(--border-control-hover)]",
                  ].join(" ")}
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                loading={sending}
                disabled={sending || trimmedLength === 0}
                aria-label="Send message"
                className="min-h-11 shrink-0 rounded-[12px] px-4"
              >
                Send
              </Button>
            </div>

            {(fieldError || showCharCounter) && (
              <div className="flex items-center justify-between gap-2 px-0.5 text-[11px]">
                {fieldError ? (
                  <p id="internal-message-error" role="alert" className="text-[var(--semantic-error-text)]">
                    {fieldError}
                  </p>
                ) : (
                  <span />
                )}
                {showCharCounter && (
                  <span
                    className={`tabular-nums ${
                      charCount > MESSAGE_MAX_LENGTH
                        ? "text-[var(--semantic-error-text)] font-medium"
                        : "text-[var(--text-tertiary)]"
                    }`}
                  >
                    {charCount}/{MESSAGE_MAX_LENGTH}
                  </span>
                )}
              </div>
            )}
          </form>
        )}
      </div>
      )}
    </div>
  );
}

export function InternalConversationPane(props) {
  return (
    <InternalConversationPaneInner
      key={props.complaintId ?? "default"}
      {...props}
    />
  );
}
