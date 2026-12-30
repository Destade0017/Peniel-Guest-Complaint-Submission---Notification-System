import { ArrowIcon } from "./ArrowIcon.jsx";

export function GuestCareActionsSection({ links }) {
  return (
    <section
      id="care-actions"
      aria-labelledby="care-actions-heading"
      className="scroll-mt-20 bg-[var(--bg-guest-canvas)] py-12 sm:py-16 lg:py-20"
    >
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-2 border-b border-[var(--border-hairline)] pb-5 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-ink)]">
              Guest Care Services
            </p>
            <h2
              id="care-actions-heading"
              className="font-editorial mt-2 text-[1.75rem] leading-[1.14] font-normal tracking-[-0.02em] text-[var(--text-primary)] sm:text-[2.125rem] lg:text-[2.375rem]"
            >
              Direct Pathways for Your Stay
            </h2>
          </div>
          <p className="max-w-[36ch] text-[14.5px] leading-[1.55] text-[var(--text-secondary)]">
            Choose an option below to continue directly to the Guest Portal.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-5 lg:mt-10 lg:grid-cols-12 lg:gap-6">
          {/* Primary Action — Deep Peniel Pine */}
          <article className="pine-surface flex flex-col justify-between rounded-[14px] border border-[var(--brand-pine-active)] bg-[var(--brand-pine)] p-6 text-[var(--text-on-brand)] sm:p-8 lg:col-span-7 lg:p-10">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-on-dark)] tabular-nums">
                01 · Primary Action
              </p>

              <h3 className="font-editorial mt-4 text-[1.625rem] leading-[1.16] font-normal tracking-[-0.02em] text-[var(--text-on-brand)] sm:text-[1.9375rem] lg:text-[2.125rem]">
                Submit a Complaint
              </h3>

              <p className="mt-3.5 max-w-[48ch] text-[15px] leading-[1.65] text-[var(--bg-guest-canvas)]/88 sm:text-[15.5px]">
                Report a maintenance, housekeeping, billing, or in-stay concern. Every submission
                is recorded securely for Management review and confirmed by email.
              </p>

              <ul className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/15 pt-5 text-[13px] text-[var(--bg-guest-canvas)]/82">
                <li className="inline-flex items-center gap-2 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="h-1 w-1 shrink-0 rounded-full bg-[var(--brand-brass-on-dark)]"
                  />
                  <span>Unique reference</span>
                </li>
                <li className="inline-flex items-center gap-2 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="h-1 w-1 shrink-0 rounded-full bg-[var(--brand-brass-on-dark)]"
                  />
                  <span>Confirmation email</span>
                </li>
                <li className="inline-flex items-center gap-2 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="h-1 w-1 shrink-0 rounded-full bg-[var(--brand-brass-on-dark)]"
                  />
                  <span>Personal tracking link</span>
                </li>
              </ul>
            </div>

            <div className="mt-8">
              <a
                href={links.submitComplaintUrl}
                className="group inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-[10px] bg-[var(--bg-guest-canvas)] px-6 py-3 text-[15px] font-semibold text-[var(--brand-pine)] transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:bg-white sm:w-auto"
              >
                <span>Submit a Complaint</span>
                <ArrowIcon />
              </a>
            </div>
          </article>

          {/* Secondary Actions — Clean White Cards */}
          <div className="flex flex-col gap-5 sm:gap-6 md:grid md:grid-cols-2 lg:col-span-5 lg:flex lg:flex-col">
            <article className="flex flex-1 flex-col justify-between rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-6 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-[var(--border-strong)] sm:p-7">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-ink)] tabular-nums">
                  02 · Status &amp; Updates
                </p>

                <h3 className="font-editorial mt-3 text-[1.25rem] leading-[1.24] font-medium tracking-[-0.015em] text-[var(--text-primary)] sm:text-[1.375rem]">
                  Track a Complaint
                </h3>

                <p className="mt-2.5 text-[14.5px] leading-[1.62] text-[var(--text-secondary)]">
                  Check current progress and shared updates using your personal tracking link or
                  reference number and email.
                </p>
              </div>

              <div className="mt-6">
                <a
                  href={links.trackComplaintUrl}
                  className="group inline-flex min-h-11 w-full items-center justify-between gap-2 rounded-[10px] border border-[var(--brand-pine-border)] bg-[var(--bg-guest-canvas)] px-4 py-2.5 text-[14px] font-medium text-[var(--brand-pine)] transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-[var(--brand-pine)] hover:bg-[var(--bg-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)] sm:w-auto sm:justify-start"
                >
                  <span>Track a Complaint</span>
                  <ArrowIcon />
                </a>
              </div>
            </article>

            <article className="flex flex-1 flex-col justify-between rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-6 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-[var(--border-strong)] sm:p-7">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-ink)] tabular-nums">
                  03 · Stay Reflections
                </p>

                <h3 className="font-editorial mt-3 text-[1.25rem] leading-[1.24] font-medium tracking-[-0.015em] text-[var(--text-primary)] sm:text-[1.375rem]">
                  Share Feedback
                </h3>

                <p className="mt-2.5 text-[14.5px] leading-[1.62] text-[var(--text-secondary)]">
                  Leave a compliment, suggestion, or general reflection on your stay&mdash;recorded
                  for Management review, with your details or anonymously.
                </p>
              </div>

              <div className="mt-6">
                <a
                  href={links.shareFeedbackUrl}
                  className="group inline-flex min-h-11 w-full items-center justify-between gap-2 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-guest-canvas)] px-4 py-2.5 text-[14px] font-medium text-[var(--brand-pine)] transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-[var(--brand-pine)] hover:bg-[var(--bg-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)] sm:w-auto sm:justify-start"
                >
                  <span>Share Feedback</span>
                  <ArrowIcon />
                </a>
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}
