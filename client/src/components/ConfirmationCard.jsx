import { useState } from "react";

export function ConfirmationCard({ reference, onSubmitAnother }) {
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
          complaint and routed it to the appropriate team.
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

      <p className="mt-5 text-center text-sm text-slate-600">
        Please keep this reference number for your records in case you need to follow up
        with our front desk.
      </p>

      <div className="mt-6 text-center">
        <button
          type="button"
          onClick={onSubmitAnother}
          className="inline-flex w-full justify-center rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2 sm:w-auto"
        >
          Submit another complaint
        </button>
      </div>
    </section>
  );
}
