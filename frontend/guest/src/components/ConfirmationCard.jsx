import { useEffect, useRef, useState } from "react";
import { Button, Card, CardContent } from "@shared/components/ui/index.js";

export function ConfirmationCard({
  reference,
  trackingUrl,
  canTrack,
  onTrackNow,
  onSubmitAnother,
}) {
  const [copyStatus, setCopyStatus] = useState("");
  const headingRef = useRef(null);
  const showTrackAction = Boolean(canTrack || trackingUrl);

  useEffect(() => {
    headingRef.current?.focus();
  }, [reference]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(reference);
      setCopyStatus("Reference copied to clipboard.");
      setTimeout(() => setCopyStatus(""), 2500);
    } catch {
      setCopyStatus("Unable to copy automatically. Please copy the reference above.");
    }
  }

  return (
    <Card role="status" aria-live="polite" className="overflow-hidden">
      <CardContent className="px-5 py-8 sm:px-8 sm:py-10">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)] text-[var(--brand-pine)]">
          <svg
            className="h-6 w-6"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2.2}
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        </div>

        <div className="mt-5 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--brand-brass-ink)]">
            Submission Recorded
          </p>
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="font-guest-display mt-1.5 text-[24px] font-medium tracking-[-0.02em] text-[var(--text-primary)] focus:outline-none sm:text-[28px]"
          >
            Complaint Received
          </h2>
          <p className="mx-auto mt-2.5 max-w-lg text-[14px] leading-relaxed text-[var(--text-secondary)]">
            Thank you for reaching out. Peniel Serviced Apartments has recorded your complaint for
            Management review and team assignment, and a confirmation with your tracking details is
            on its way to your email.
          </p>
        </div>

        <div className="mt-7 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/80 p-5 text-center sm:p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
            Complaint Reference Number
          </p>
          <p
            data-testid="complaint-reference"
            className="mt-2 tabular-nums-mono text-lg font-semibold tracking-wide text-[var(--text-primary)] sm:text-xl"
          >
            {reference}
          </p>

          <div className="mt-4 flex flex-col items-center gap-1.5">
            <Button variant="secondary" size="sm" onClick={handleCopy}>
              {copyStatus === "Reference copied to clipboard." ? "Copied" : "Copy reference"}
            </Button>
            <span aria-live="polite" className="min-h-4 text-xs text-[var(--text-secondary)]">
              {copyStatus}
            </span>
          </div>
        </div>

        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          {showTrackAction && (
            <Button variant="primary" size="lg" onClick={onTrackNow}>
              Track Complaint Status
            </Button>
          )}
          <Button variant="secondary" size="lg" onClick={onSubmitAnother}>
            Submit another complaint
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
