import { useState } from "react";

export function ConfirmationCard({ reference, trackingUrl, onTrackNow, onSubmitAnother }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section
      role="status"
      aria-live="polite"
      className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm sm:p-8"
    >
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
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
        <h2 className="text-xl font-semibold text-slate-900 sm:text-2xl">
          Complaint Received
        </h2>
        <p className="mt-2 text-sm text-slate-600 sm:text-base">
          Thank you for letting us know. Peniel Serviced Apartments has received your
          complaint, routed it to the responsible team, and sent a confirmation with your
          tracking link to your email.
        </p>
      </div>

      <div className="mt-6 rounded-xl border border-slate-200 bg-stone-50 p-4 text-center">
        <p className="text-xs font-medium tracking-wider text-slate-500 uppercase">
          Complaint Reference Number
        </p>
        <p
          data-testid="complaint-reference"
          className="mt-1 font-mono text-lg font-bold tracking-wide text-slate-900 sm:text-xl"
        >
          {reference}
        </p>
        <button
          type="button"
          onClick={handleCopy}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2"
        >
          {copied ? "Copied!" : "Copy reference"}
        </button>
      </div>

      <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
        {trackingUrl && (
          <button
            type="button"
            onClick={onTrackNow}
            className="inline-flex justify-center rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2"
          >
            Track Complaint Status
          </button>
        )}
        <button
          type="button"
          onClick={onSubmitAnother}
          className="inline-flex justify-center rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2"
        >
          Submit another complaint
        </button>
      </div>
    </section>
  );
}
