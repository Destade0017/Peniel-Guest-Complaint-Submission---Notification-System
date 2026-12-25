import { ArrowIcon } from "./ArrowIcon.jsx";

export function AssistanceSection({ links }) {
  const rows = [
    {
      label: "Report a Stay Issue",
      linkText: "Submit a Complaint",
      href: links.submitComplaintUrl,
    },
    {
      label: "Already Have a Reference?",
      linkText: "Track Your Complaint",
      href: links.trackComplaintUrl,
    },
    {
      label: "Compliments & Suggestions",
      linkText: "Share Feedback",
      href: links.shareFeedbackUrl,
    },
  ];

  return (
    <section
      id="assistance"
      aria-labelledby="assistance-heading"
      className="scroll-mt-20 pb-16 sm:pb-20 lg:pb-24"
    >
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-6 sm:p-8 lg:grid-cols-12 lg:items-start lg:gap-12 lg:p-12">
          <div className="lg:col-span-7">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-ink)] tabular-nums">
              04 · Additional Assistance
            </p>
            <h2
              id="assistance-heading"
              className="font-editorial mt-2.5 text-[1.75rem] leading-[1.15] font-normal tracking-[-0.02em] text-[var(--text-primary)] sm:text-[2.125rem]"
            >
              In-Stay &amp; Online Support
            </h2>
            <p className="mt-4 max-w-[54ch] text-[15px] leading-[1.68] text-[var(--text-secondary)]">
              For immediate physical assistance inside your apartment, please speak with Peniel
              Front Desk directly. For formal logging, status tracking, or written feedback, use
              the Peniel Guest Care Portal.
            </p>
          </div>

          <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)] lg:col-span-5 lg:border-t-0">
            {rows.map((row) => (
              <div
                key={row.href}
                className="flex flex-wrap items-center justify-between gap-2 py-4 first:pt-4 lg:first:pt-0 last:pb-0"
              >
                <span className="text-[13px] font-medium text-[var(--text-tertiary)]">
                  {row.label}
                </span>
                <a
                  href={row.href}
                  className="group inline-flex min-h-11 items-center gap-1.5 text-[14px] font-medium text-[var(--brand-pine)] underline decoration-[var(--brand-pine-border)] underline-offset-4 transition-colors duration-[var(--duration-fast)] hover:decoration-[var(--brand-pine)]"
                >
                  <span>{row.linkText}</span>
                  <ArrowIcon />
                </a>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
