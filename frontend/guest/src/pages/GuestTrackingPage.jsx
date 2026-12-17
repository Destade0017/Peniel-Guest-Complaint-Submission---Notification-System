import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, lookupComplaintManual, trackComplaintByToken } from "../api/guestComplaints.js";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Skeleton,
} from "@shared/components/ui/index.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const LIFECYCLE_STEPS = [
  { key: "SUBMITTED", label: "Submitted" },
  { key: "ASSIGNED", label: "Assigned" },
  { key: "IN_PROGRESS", label: "In Progress" },
  { key: "RESOLUTION_SUBMITTED", label: "Awaiting Review" },
  { key: "CLOSED", label: "Closed" },
];

const GUEST_STATUS_DISPLAY = Object.freeze({
  SUBMITTED: { label: "Submitted", tone: "pending", stepIndex: 0 },
  ASSIGNED: { label: "Assigned", tone: "info", stepIndex: 1 },
  IN_PROGRESS: { label: "In Progress", tone: "info", stepIndex: 2 },
  RESOLUTION_SUBMITTED: { label: "Awaiting Review", tone: "warning", stepIndex: 3 },
  RESOLVED: { label: "Resolved", tone: "success", stepIndex: 3 },
  CLOSED: { label: "Closed", tone: "success", stepIndex: 4 },
  REJECTED: { label: "Not Progressed", tone: "neutral", stepIndex: -1 },
});

function formatTimestamp(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function classifyTrackingError(err, mode) {
  if (err instanceof ApiError) {
    if (err.status === 429) {
      return {
        tone: "warning",
        retryable: true,
        message: "Too many tracking requests. Please wait a moment and try again.",
      };
    }
    if (err.status === 404) {
      return {
        tone: "error",
        retryable: false,
        message:
          mode === "token"
            ? "This tracking link is invalid or has expired. You can also look up your complaint using your reference number and email below."
            : "No complaint matched the provided reference and email.",
      };
    }
    if (err.status === 400) {
      return {
        tone: "error",
        retryable: false,
        message: "Please enter a valid complaint reference number and email address.",
      };
    }
    return {
      tone: "error",
      retryable: true,
      message: "Unable to check your complaint status right now. Please try again.",
    };
  }

  return {
    tone: "error",
    retryable: true,
    message:
      "We could not reach the server to check your complaint status. Please check your connection and try again.",
  };
}

function StatusProgression({ status }) {
  const display = GUEST_STATUS_DISPLAY[status] || {
    label: status || "Submitted",
    tone: "neutral",
    stepIndex: 0,
  };

  if (status === "REJECTED") {
    return (
      <div
        aria-label="Complaint status summary"
        className="rounded-xl border border-[var(--semantic-neutral-border)] bg-[var(--bg-subtle)]/85 p-4 sm:p-5"
      >
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
              <path
                fillRule="evenodd"
                d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-7-4a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM9 9a.75.75 0 0 0 0 1.5h.253a.25.25 0 0 1 .244.304l-.459 2.066A1.75 1.75 0 0 0 10.747 15H11a.75.75 0 0 0 0-1.5h-.253a.25.25 0 0 1-.244-.304l.459-2.066A1.75 1.75 0 0 0 9.253 9H9Z"
                clipRule="evenodd"
              />
            </svg>
          </span>
          <div>
            <p className="text-[13px] font-semibold text-[var(--text-primary)]">
              Not Progressed
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-secondary)]">
              This request has been reviewed and closed without further progression. If you have
              questions or need assistance, please contact our Front Desk.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const isLegacyResolved = status === "RESOLVED";
  const currentIndex = display.stepIndex;

  return (
    <div aria-label="Complaint progress" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
          Status Progression
        </p>
        {status === "RESOLUTION_SUBMITTED" && (
          <span className="text-xs font-medium text-[var(--semantic-warning-text)]">
            Management review in progress
          </span>
        )}
        {status === "CLOSED" && (
          <span className="text-xs font-medium text-[var(--semantic-success-text)]">
            Completed
          </span>
        )}
        {isLegacyResolved && (
          <span className="text-xs font-medium text-[var(--semantic-success-text)]">
            Resolved
          </span>
        )}
      </div>

      <ol className="grid grid-cols-1 gap-2 sm:grid-cols-5">
        {LIFECYCLE_STEPS.map((step, index) => {
          const isCompleted =
            status === "CLOSED"
              ? true
              : isLegacyResolved
                ? index <= 3
                : index < currentIndex;
          const isCurrent =
            status !== "CLOSED" && !isLegacyResolved && index === currentIndex;
          const label =
            isLegacyResolved && step.key === "RESOLUTION_SUBMITTED"
              ? "Resolved"
              : step.label;

          return (
            <li
              key={step.key}
              aria-current={isCurrent ? "step" : undefined}
              className={[
                "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 transition-[background-color,border-color] duration-[var(--duration-base)] ease-[var(--ease-out)] sm:flex-col sm:items-start sm:gap-2",
                isCurrent
                  ? "border-[var(--brand-brass)] bg-[var(--brand-brass-tint)]"
                  : isCompleted
                    ? "border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)]/75"
                    : "border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55",
              ].join(" ")}
            >
              <span
                aria-hidden="true"
                className={[
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums-mono",
                  isCompleted
                    ? "bg-[var(--brand-pine)] text-[var(--text-on-brand)]"
                    : isCurrent
                      ? "bg-[var(--brand-brass-ink)] text-[var(--text-on-brand)]"
                      : "border border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-tertiary)]",
                ].join(" ")}
              >
                {isCompleted ? (
                  <svg viewBox="0 0 16 16" fill="currentColor" className="h-3 w-3">
                    <path
                      fillRule="evenodd"
                      d="M12.416 3.376a.75.75 0 0 1 .208 1.04l-5 7.5a.75.75 0 0 1-1.154.114l-3-3a.75.75 0 0 1 1.06-1.06l2.353 2.353 4.493-6.74a.75.75 0 0 1 1.04-.207Z"
                      clipRule="evenodd"
                    />
                  </svg>
                ) : (
                  index + 1
                )}
              </span>
              <span
                className={[
                  "text-xs leading-tight",
                  isCurrent
                    ? "font-semibold text-[var(--text-primary)]"
                    : isCompleted
                      ? "font-medium text-[var(--brand-pine)]"
                      : "font-medium text-[var(--text-tertiary)]",
                ].join(" ")}
              >
                {label}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function TrackingLoadingSkeleton() {
  return (
    <Card aria-busy="true" aria-label="Loading complaint status">
      <CardContent className="space-y-5 pt-6 sm:px-7 sm:py-7">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-3.5 w-48" />
          </div>
          <Skeleton className="h-6 w-24 rounded-full" />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-xl" />
          ))}
        </div>
        <div className="space-y-2.5 pt-2">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
      </CardContent>
    </Card>
  );
}

export function GuestTrackingPage({ initialToken = "" }) {
  const [reference, setReference] = useState("");
  const [email, setEmail] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [complaint, setComplaint] = useState(null);
  const [loading, setLoading] = useState(Boolean(initialToken));
  const [errorState, setErrorState] = useState(null);
  const [lastAttempt, setLastAttempt] = useState(null);
  const refInputRef = useRef(null);
  const emailInputRef = useRef(null);

  const runTokenLookup = useCallback(async (token) => {
    if (!token) return;
    setLoading(true);
    setErrorState(null);
    setLastAttempt({ mode: "token", token });
    try {
      const data = await trackComplaintByToken(token);
      setComplaint(data);
    } catch (err) {
      setComplaint(null);
      setErrorState(classifyTrackingError(err, "token"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialToken) return undefined;
    // Strip token from URL bar immediately to prevent leakage via browser history or Referer headers
    if (typeof window !== "undefined" && window.location.search.includes("token=")) {
      window.history.replaceState({}, "", "/track");
    }

    let cancelled = false;
    setLoading(true);
    setErrorState(null);
    setLastAttempt({ mode: "token", token: initialToken });

    trackComplaintByToken(initialToken)
      .then((data) => {
        if (!cancelled) setComplaint(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setComplaint(null);
          setErrorState(classifyTrackingError(err, "token"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [initialToken]);

  async function executeManualLookup(refValue, emailValue) {
    setLoading(true);
    setErrorState(null);
    setLastAttempt({ mode: "manual", reference: refValue, email: emailValue });
    try {
      const data = await lookupComplaintManual(refValue, emailValue);
      setComplaint(data);
    } catch (err) {
      setComplaint(null);
      setErrorState(classifyTrackingError(err, "manual"));
    } finally {
      setLoading(false);
    }
  }

  async function handleLookup(event) {
    event.preventDefault();
    if (loading) return;

    const trimmedRef = reference.trim().toUpperCase();
    const trimmedEmail = email.trim().toLowerCase();
    const errors = {};

    if (trimmedRef.length < 4 || trimmedRef.length > 40) {
      errors.reference = "Enter a valid complaint reference number.";
    }
    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = "Enter the email address used when submitting your complaint.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      if (errors.reference) {
        refInputRef.current?.focus();
      } else if (errors.email) {
        emailInputRef.current?.focus();
      }
      return;
    }

    setFieldErrors({});
    await executeManualLookup(trimmedRef, trimmedEmail);
  }

  async function handleRetry() {
    if (loading || !lastAttempt) return;
    if (lastAttempt.mode === "token") {
      await runTokenLookup(lastAttempt.token);
    } else if (lastAttempt.mode === "manual") {
      await executeManualLookup(lastAttempt.reference, lastAttempt.email);
    }
  }

  function handleNewLookup() {
    setComplaint(null);
    setErrorState(null);
    setReference("");
    setEmail("");
    setFieldErrors({});
    refInputRef.current?.focus();
  }

  const statusMeta = complaint
    ? GUEST_STATUS_DISPLAY[complaint.status] || {
        label: complaint.status || "Unknown",
        tone: "neutral",
      }
    : null;

  const updates = Array.isArray(complaint?.updates) ? complaint.updates : [];

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <CardHeader className="border-b border-[var(--border-hairline)] pb-5 sm:px-7 sm:pt-7">
          <CardTitle>Track Your Complaint</CardTitle>
          <CardDescription>
            Enter your complaint reference number and the email address used when submitting to
            view the latest guest-visible status.
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-6 pb-7 sm:px-7 sm:pt-7 sm:pb-8">
          <form onSubmit={handleLookup} noValidate className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">
              <Input
                ref={refInputRef}
                id="track-ref"
                name="reference"
                type="text"
                label="Reference Number"
                required
                value={reference}
                disabled={loading}
                error={fieldErrors.reference}
                onChange={(e) => {
                  setReference(e.target.value);
                  if (fieldErrors.reference) {
                    setFieldErrors((prev) => ({ ...prev, reference: undefined }));
                  }
                }}
                placeholder="PEN-20261216-XXXXXX"
                className="tabular-nums-mono"
              />

              <Input
                ref={emailInputRef}
                id="track-email"
                name="email"
                type="email"
                label="Email Address"
                autoComplete="email"
                required
                value={email}
                disabled={loading}
                error={fieldErrors.email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) {
                    setFieldErrors((prev) => ({ ...prev, email: undefined }));
                  }
                }}
                placeholder="you@example.com"
              />
            </div>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-center gap-2 text-xs text-[var(--text-tertiary)]">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="h-3.5 w-3.5 shrink-0 text-[var(--brand-pine)]"
                >
                  <path
                    fillRule="evenodd"
                    d="M10 1a4.5 4.5 0 0 0-4.5 4.5V9H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5V5.5A4.5 4.5 0 0 0 10 1Zm3 8V5.5a3 3 0 1 0-6 0V9h6Z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>For your privacy, only guest-visible status and updates are displayed here.</span>
              </p>
              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={loading}
                className="w-full shrink-0 sm:w-auto sm:min-w-[152px]"
              >
                {loading ? "Checking..." : "Check Status"}
              </Button>
            </div>
          </form>

          {errorState && (
            <div className="mt-5">
              <Alert
                tone={errorState.tone}
                action={
                  errorState.retryable ? (
                    <Button variant="secondary" size="sm" onClick={handleRetry} disabled={loading}>
                      Retry
                    </Button>
                  ) : null
                }
              >
                {errorState.message}
              </Alert>
            </div>
          )}
        </CardContent>
      </Card>

      {loading && <TrackingLoadingSkeleton />}

      {!loading && complaint && (
        <Card
          role="region"
          aria-label="Complaint status details"
          aria-live="polite"
          className="animate-peniel-fade overflow-hidden"
        >
          <CardContent className="space-y-7 pt-6 pb-7 sm:px-7 sm:pt-7 sm:pb-8">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
              <div className="min-w-0 flex-1">
                <p
                  data-testid="tracked-reference"
                  className="tabular-nums-mono text-xs font-semibold uppercase tracking-[0.1em] text-[var(--brand-brass-ink)]"
                >
                  {complaint.reference}
                </p>
                <h2 className="font-guest-display mt-1.5 text-[22px] font-medium leading-snug tracking-[-0.02em] text-[var(--text-primary)] sm:text-[26px]">
                  {complaint.subject}
                </h2>
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  <span>{complaint.categoryLabel || complaint.category}</span>
                  {complaint.createdAt && (
                    <>
                      <span aria-hidden="true"> &bull; </span>
                      <span>Submitted {formatTimestamp(complaint.createdAt)}</span>
                    </>
                  )}
                </p>
                {(complaint.closedAt || complaint.resolvedAt) && (
                  <p className="mt-1 text-xs text-[var(--text-tertiary)]">
                    {complaint.closedAt
                      ? `Closed ${formatTimestamp(complaint.closedAt)}`
                      : `Resolved ${formatTimestamp(complaint.resolvedAt)}`}
                  </p>
                )}
              </div>

              <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
            </div>

            <StatusProgression status={complaint.status} />

            {complaint.resolutionSummary && (
              <div className="rounded-xl border border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)]/75 p-4 sm:p-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--brand-pine)]">
                  Resolution Summary
                </p>
                <p className="mt-2 text-[14px] leading-relaxed text-[var(--text-primary)]">
                  {complaint.resolutionSummary}
                </p>
              </div>
            )}

            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                  Guest-Visible Updates
                </h3>
                {updates.length > 0 && (
                  <span className="tabular-nums-mono text-xs text-[var(--text-tertiary)]">
                    {updates.length} {updates.length === 1 ? "update" : "updates"}
                  </span>
                )}
              </div>

              {updates.length > 0 ? (
                <ol className="relative space-y-3.5 border-l-2 border-[var(--border-hairline)] pl-5">
                  {updates.map((upd) => (
                    <li
                      key={upd.id}
                      className="relative rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/65 p-4"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute -left-[26px] top-5 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg-elevated)] bg-[var(--brand-pine)]"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                          <span>{upd.authorLabel}</span>
                        </span>
                        <span className="tabular-nums-mono text-[var(--text-tertiary)]">
                          {formatTimestamp(upd.createdAt)}
                        </span>
                      </div>
                      <p className="mt-2 text-[14px] leading-relaxed text-[var(--text-secondary)]">
                        {upd.message}
                      </p>
                    </li>
                  ))}
                </ol>
              ) : (
                <EmptyState
                  title="No updates posted yet"
                  description={
                    complaint.status === "CLOSED"
                      ? "This complaint has been closed. Thank you for bringing it to our attention."
                      : "Our team has received your complaint and will post guest-visible updates here as needed."
                  }
                />
              )}
            </div>

            <div className="flex justify-end border-t border-[var(--border-hairline)] pt-5">
              <Button variant="secondary" size="sm" onClick={handleNewLookup}>
                Check another complaint
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
