import { useState } from "react";
import { Button, Card, CardContent } from "@shared/components/ui/index.js";

export function FeedbackConfirmationCard({ reference, isAnonymous = false, onSubmitAnother }) {
  const [copyStatus, setCopyStatus] = useState("");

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
    <Card role="status" aria-live="polite" className="animate-peniel-fade overflow-hidden">
      <CardContent className="pt-8 pb-8 sm:px-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-sage-tint)] border border-[#cbd8cf] text-[var(--accent-sage-ink)]">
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
            Thank You for Your Feedback
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-[14px] leading-relaxed text-[var(--text-secondary)]">
            {isAnonymous
              ? "Your anonymous feedback has been received and recorded for Management review to help us continually improve the guest experience at Peniel Serviced Apartments."
              : "Your feedback has been received and recorded for Management review to help us continually improve the guest experience at Peniel Serviced Apartments."}
          </p>
        </div>

        <div className="mt-6 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/80 p-5 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
            Feedback Reference Number
          </p>
          <p
            data-testid="feedback-reference"
            className="mt-1.5 select-all tabular-nums-mono text-lg font-semibold tracking-wide text-[var(--text-primary)] sm:text-xl"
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

        <div className="mt-6 flex justify-center">
          <Button variant="secondary" size="lg" onClick={onSubmitAnother}>
            Submit another feedback
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
