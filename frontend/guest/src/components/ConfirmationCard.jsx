import { useState } from "react";
import { Button, Card, CardContent } from "@shared/components/ui/index.js";

export function ConfirmationCard({
  reference,
  trackingUrl,
  canTrack,
  onTrackNow,
  onSubmitAnother,
}) {
  const [copyStatus, setCopyStatus] = useState("");
  const showTrackAction = Boolean(canTrack || trackingUrl);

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
      <CardContent className="pt-8 pb-8 sm:px-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--semantic-success-bg)] border border-[var(--semantic-success-border)] text-[var(--semantic-success-text)]">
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

        <div className="mt-4 text-center">
          <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Complaint Received
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-[14px] leading-relaxed text-[var(--text-secondary)]">
            Thank you for reaching out. Peniel Serviced Apartments has recorded your complaint for
            Management review and team assignment, and a confirmation with your tracking details is
            on its way to your email.
          </p>
        </div>

        <div className="mt-6 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/80 p-5 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
            Complaint Reference Number
          </p>
          <p
            data-testid="complaint-reference"
            className="mt-1.5 tabular-nums-mono text-lg font-semibold tracking-wide text-[var(--text-primary)] sm:text-xl"
          >
            {reference}
          </p>

          <div className="mt-3.5 flex flex-col items-center gap-1.5">
            <Button variant="secondary" size="sm" onClick={handleCopy}>
              {copyStatus === "Reference copied to clipboard." ? "Copied" : "Copy reference"}
            </Button>
            <span aria-live="polite" className="min-h-4 text-xs text-[var(--text-secondary)]">
              {copyStatus}
            </span>
          </div>
        </div>

        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          {showTrackAction && (
            <Button variant="amber" size="lg" onClick={onTrackNow}>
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
