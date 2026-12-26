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
  Input,
  Textarea,
} from "@shared/components/ui/index.js";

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

function generateClientRequestId() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `guest-comm-${globalThis.crypto.randomUUID()}`;
  }
  return `guest-comm-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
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

function readScopedDraft(storeRef, complaintId) {
  const current = storeRef?.current;
  if (current && complaintId && current.complaintId === complaintId) {
    return current;
  }
  return { subject: "", bodyText: "", pendingRequest: null };
}

function ComplaintGuestCommunicationPanelInner({
  complaint,
  userRole,
  busyAction,
  commFieldErrors = {},
  onSendGuestCommunication,
  onDismissAwaitingCommunication,
  embedded = false,
  draftStoreRef = null,
}) {
  const isAuthorisedRole = userRole === "MANAGEMENT" || userRole === "FRONT_DESK";
  const complaintId = complaint?.id || null;
  const [subject, setSubject] = useState(() => readScopedDraft(draftStoreRef, complaintId).subject);
  const [bodyText, setBodyText] = useState(() => readScopedDraft(draftStoreRef, complaintId).bodyText);
  const [localErrors, setLocalErrors] = useState({});
  const [dismissConfirmOpen, setDismissConfirmOpen] = useState(false);

  // Stable idempotency snapshot bound to complaintId + normalized payload: { id, complaintId, subject, bodyText }
  const pendingRequestRef = useRef(readScopedDraft(draftStoreRef, complaintId).pendingRequest || null);

  function syncDraftStore(nextSubject, nextBodyText, nextPending) {
    if (!draftStoreRef) return;
    draftStoreRef.current = {
      complaintId,
      subject: nextSubject,
      bodyText: nextBodyText,
      pendingRequest: nextPending,
    };
  }

  if (!isAuthorisedRole) {
    return null;
  }

  const isBusy = Boolean(busyAction);
  const isAnonymised = Boolean(complaint.anonymisedAt);
  const hasGuestEmail =
    !isAnonymised && typeof complaint.email === "string" && complaint.email.trim().length > 0;
  const communications = Array.isArray(complaint.communications) ? complaint.communications : [];

  async function handleSendSubmit(event) {
    event.preventDefault();
    if (isBusy || !hasGuestEmail) return;

    const trimmedSubject = subject.trim();
    const trimmedBody = bodyText.trim();
    const errs = {};

    if (trimmedSubject.length < 3) {
      errs.subject = "Subject must be at least 3 characters.";
    } else if (trimmedSubject.length > 160) {
      errs.subject = "Subject must be 160 characters or fewer.";
    }

    if (trimmedBody.length < 5) {
      errs.bodyText = "Message body must be at least 5 characters.";
    } else if (trimmedBody.length > 5000) {
      errs.bodyText = "Message body must be 5000 characters or fewer.";
    }

    if (Object.keys(errs).length > 0) {
      setLocalErrors(errs);
      return;
    }

    setLocalErrors({});

    const prev = pendingRequestRef.current;
    const isExactRetry =
      prev !== null &&
      prev.complaintId === complaintId &&
      prev.subject === trimmedSubject &&
      prev.bodyText === trimmedBody;
    const requestId = isExactRetry ? prev.id : generateClientRequestId();

    pendingRequestRef.current = {
      id: requestId,
      complaintId,
      subject: trimmedSubject,
      bodyText: trimmedBody,
    };
    syncDraftStore(subject, bodyText, pendingRequestRef.current);

    const res = await onSendGuestCommunication({
      subject: trimmedSubject,
      bodyText: trimmedBody,
      clientRequestId: requestId,
    });

    if (res?.ok) {
      setSubject("");
      setBodyText("");
      pendingRequestRef.current = null;
      syncDraftStore("", "", null);
    }
  }

  async function handleConfirmDismiss() {
    if (isBusy) return;
    await onDismissAwaitingCommunication();
    setDismissConfirmOpen(false);
  }

  const content = (
    <>
      {complaint.awaitingGuestCommunication && (
        <Alert
          tone="external"
          title="Guest communication reminder active"
          action={
            <Button
              variant="secondary"
              size="sm"
              disabled={isBusy}
              loading={busyAction === "dismiss-awaiting"}
              onClick={() => setDismissConfirmOpen(true)}
            >
              Dismiss Reminder
            </Button>
          }
        >
          This complaint was flagged for guest follow-up after a workflow update. Send a guest
          message below or dismiss the reminder if no email is needed.
        </Alert>
      )}

      {/* Sent Guest Communication History */}
      <div className="space-y-2.5">
        <h3 className="text-[11px] font-semibold tracking-[0.06em] text-[var(--staff-external-text)] uppercase">
          Sent Guest Communications ({communications.length})
        </h3>

        {communications.length === 0 ? (
          <p className="rounded-xl border border-[var(--staff-external-border)] bg-[var(--staff-external-bg)]/40 px-3.5 py-3 text-[13px] text-[var(--staff-external-text)]">
            No guest communications have been sent for this complaint yet.
          </p>
        ) : (
          <ol className="space-y-3">
            {communications.map((comm) => (
              <li
                key={comm.id}
                className="rounded-xl border border-[var(--staff-external-border)] border-l-[3px] border-l-[var(--staff-external-border-accent)] bg-[var(--staff-external-bg)]/55 p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-[var(--staff-external-text)]">
                      {comm.sentByLabel || comm.sentByRole || "Staff"}
                    </span>
                    <Badge tone="external" dot={false}>
                      Guest Email
                    </Badge>
                    {!isAnonymised &&
                      typeof comm.toEmail === "string" &&
                      comm.toEmail.trim().length > 0 && (
                        <span className="break-all text-xs text-[var(--staff-external-text)]/85">
                          to {comm.toEmail}
                        </span>
                      )}
                  </div>
                  <span className="text-xs text-[var(--staff-external-text)]/80 tabular-nums">
                    {formatDateTime(comm.createdAt)}
                  </span>
                </div>
                <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                  {comm.subject}
                </p>
                <p className="text-[14px] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap break-words">
                  {comm.bodyText}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* Composer */}
      <div className="border-t border-[var(--staff-external-border)] pt-5">
        {!hasGuestEmail ? (
          <Alert tone="external" title="Guest communication unavailable">
            {isAnonymised
              ? "Guest email is unavailable because this complaint has been anonymised."
              : "No guest email address is available for this complaint."}
          </Alert>
        ) : (
          <form onSubmit={handleSendSubmit} noValidate className="space-y-4">
            <div className="space-y-2">
              <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                Send Email Update to Guest
              </h3>
              <div className="flex items-center gap-2 rounded-lg border border-[var(--staff-external-border)] bg-[var(--staff-external-bg)]/70 px-3 py-2 text-xs font-medium text-[var(--staff-external-text)]">
                <MailIcon />
                <span className="min-w-0 break-all">
                  Recipient: {complaint.email}
                </span>
              </div>
            </div>

            <Input
              id="guest-comm-subject"
              label="Email Subject"
              required
              value={subject}
              disabled={isBusy}
              hint="3 to 160 characters."
              error={localErrors.subject || commFieldErrors.subject}
              placeholder="e.g. Update on your room maintenance request"
              onChange={(e) => {
                const next = e.target.value;
                setSubject(next);
                syncDraftStore(next, bodyText, pendingRequestRef.current);
                setLocalErrors((prev) => ({ ...prev, subject: undefined }));
              }}
            />

            <Textarea
              id="guest-comm-body"
              label="Message to Guest"
              required
              rows={4}
              value={bodyText}
              disabled={isBusy}
              hint="5 to 5000 characters. Sent via email to the guest."
              error={localErrors.bodyText || commFieldErrors.bodyText}
              placeholder="Write a clear, courteous update for the guest..."
              onChange={(e) => {
                const next = e.target.value;
                setBodyText(next);
                syncDraftStore(subject, next, pendingRequestRef.current);
                setLocalErrors((prev) => ({ ...prev, bodyText: undefined }));
              }}
            />

            <Button
              type="submit"
              variant="primary"
              loading={busyAction === "send-guest-comm"}
              disabled={isBusy}
            >
              Send Guest Email
            </Button>
          </form>
        )}
      </div>
    </>
  );

  const dismissDialog = (
    <ConfirmDialog
      open={dismissConfirmOpen}
      onClose={() => setDismissConfirmOpen(false)}
      onConfirm={handleConfirmDismiss}
      title="Dismiss awaiting communication reminder?"
      description="This dismisses the awaiting-communication reminder only. It does not send an email or message to the guest."
      confirmLabel="Dismiss Reminder"
      confirmVariant="primary"
      loading={busyAction === "dismiss-awaiting"}
    />
  );

  if (embedded) {
    return (
      <section aria-label="Guest Communication" className="space-y-4">
        <div className="rounded-xl border border-[var(--staff-external-border)] border-l-[3px] border-l-[var(--staff-external-border-accent)] bg-[var(--staff-external-bg)] px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--staff-external-text)]">
              <MailIcon />
              <span>GUEST EMAIL · EXTERNAL</span>
            </p>
            {complaint.awaitingGuestCommunication && (
              <Badge tone="external" dot={false}>
                Follow-up Needed
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--staff-external-text)]/90">
            Emails are delivered directly to the guest&apos;s external email address.
          </p>
        </div>
        <div className="space-y-5">{content}</div>
        {dismissDialog}
      </section>
    );
  }

  return (
    <section aria-label="Guest Communication">
    <Card className="rounded-xl border-[var(--staff-external-border)]">
      <CardHeader className="border-b border-[var(--staff-external-border)] border-l-[3px] border-l-[var(--staff-external-border-accent)] bg-[var(--staff-external-bg)] pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--staff-external-text)]">
              <MailIcon />
              <span>GUEST EMAIL · EXTERNAL</span>
            </p>
            <CardTitle>Guest Communication</CardTitle>
            <CardDescription>
              Send direct email updates to the guest and review previously queued guest messages.
            </CardDescription>
          </div>
          {complaint.awaitingGuestCommunication && (
            <Badge tone="external" dot={false}>
              Follow-up Needed
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="pt-5 space-y-5">{content}</CardContent>

      {dismissDialog}
    </Card>
    </section>
  );
}

export function ComplaintGuestCommunicationPanel(props) {
  return (
    <ComplaintGuestCommunicationPanelInner
      key={props.complaint?.id || "no-complaint"}
      {...props}
    />
  );
}
