import { ArrowIcon } from "./ArrowIcon.jsx";

export function GuestCareActionsSection({ links }) {
  return (
    <section
      id="care-actions"
      aria-labelledby="care-actions-heading"
      className="scroll-mt-20 border-t border-[var(--border-hairline)] py-14 sm:py-20 lg:py-22"
    >
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 border-b border-[var(--border-hairline)] pb-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-ink)] tabular-nums">
              01 · Guest Care Services
            </p>
            <h2
              id="care-actions-heading"
              className="font-editorial mt-2.5 text-[1.75rem] leading-[1.14] font-normal tracking-[-0.02em] text-[var(--text-primary)] sm:text-[2.25rem] lg:text-[2.5rem]"
            >
              How Can We Assist You?
            </h2>
          </div>
          <p className="max-w-[38ch] text-[14.5px] leading-[1.55] text-[var(--text-secondary)]">
            Select a direct Guest Care service for your stay.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 lg:mt-10 lg:grid-cols-12 lg:gap-7">
          {/* Dominant Primary Action — Deep Peniel Pine Signature Panel */}
          <article className="pine-surface flex flex-col justify-between rounded-[16px] border border-[var(--brand-pine-active)] bg-[var(--brand-pine)] p-5 text-[var(--bg-guest-canvas)] shadow-[var(--shadow-md)] sm:p-8 lg:col-span-7 lg:p-10">
            <div>
              <div className="flex items-center gap-3 sm:gap-3.5">
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-white/15 bg-white/10 text-[var(--brand-brass-border)] sm:h-10 sm:w-10"
                >
                  <svg
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.5}
                    className="h-5 w-5"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M4.5 5.25A1.75 1.75 0 0 1 6.25 3.5h7.5a1.75 1.75 0 0 1 1.75 1.75v6.5a1.75 1.75 0 0 1-1.75 1.75H9.25l-3.5 2.75V13.5H6.25A1.75 1.75 0 0 1 4.5 11.75v-6.5Z"
                    />
                    <path strokeLinecap="round" d="M7.75 7.5h4.5M7.75 10h2.75" />
                  </svg>
                </span>
                <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--brand-brass-border)] min-[360px]:text-[10.5px] min-[375px]:text-[11px] min-[375px]:tracking-[0.09em] min-[412px]:tracking-[0.12em] sm:tracking-[0.16em]">
                  Primary Action · Report a Concern
                </p>
              </div>

              <h3 className="font-editorial mt-5 text-[1.625rem] leading-[1.16] font-normal tracking-[-0.02em] text-[var(--text-on-brand)] sm:text-[1.875rem] lg:text-[2.125rem]">
                Submit a Complaint
              </h3>
              <p className="mt-3.5 max-w-[50ch] text-[15px] leading-[1.65] text-[var(--bg-guest-canvas)]/86 sm:text-[15.5px]">
                Report a maintenance, housekeeping, billing, or in-stay concern. Every submission
                is recorded securely for Management review and confirmed by email.
              </p>

              <ul className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/15 pt-4 text-[13px] text-[var(--bg-guest-canvas)]/82 sm:mt-6 sm:pt-5">
                <li className="inline-flex items-center gap-2 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="h-1 w-1 shrink-0 rounded-full bg-[var(--brand-brass-border)]"
                  />
                  <span>Unique reference</span>
                </li>
                <li className="inline-flex items-center gap-2 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="h-1 w-1 shrink-0 rounded-full bg-[var(--brand-brass-border)]"
                  />
                  <span>Confirmation email</span>
                </li>
                <li className="inline-flex items-center gap-2 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="h-1 w-1 shrink-0 rounded-full bg-[var(--brand-brass-border)]"
                  />
                  <span>Personal tracking link</span>
                </li>
              </ul>
            </div>

            <div className="mt-8">
              <a
                href={links.submitComplaintUrl}
                className="group inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-[10px] bg-[var(--bg-guest-canvas)] px-6 py-3 text-[15px] font-semibold text-[var(--brand-pine)] shadow-[var(--shadow-xs)] transition-[background-color,transform] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:bg-white active:scale-[0.985] sm:w-auto"
              >
                <span>Submit a Complaint</span>
                <ArrowIcon />
              </a>
            </div>
          </article>

          {/* Differentiated Secondary Pathways */}
          <div className="flex flex-col gap-6 md:grid md:grid-cols-2 lg:col-span-5 lg:flex lg:flex-col">
            {/* Track — Crisp Elevated Surface + Pine-Tint Architectural Control */}
            <article className="flex flex-1 flex-col justify-between rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-6 shadow-[var(--shadow-xs)] transition-[border-color,box-shadow] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-md)] sm:p-7">
              <div>
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] border border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)] text-[var(--brand-pine)]"
                  >
                    <svg
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.5}
                      className="h-[18px] w-[18px]"
                    >
                      <circle cx="9" cy="9" r="5.25" />
                      <path strokeLinecap="round" d="M13 13l3.25 3.25" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 9.25 8.3 10.75 11.4 7.4" />
                    </svg>
                  </span>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-tertiary)] tabular-nums">
                    02 · Status &amp; Updates
                  </p>
                </div>

                <h3 className="font-editorial mt-4 text-[1.25rem] leading-[1.25] font-medium tracking-[-0.01em] text-[var(--text-primary)] sm:text-[1.375rem]">
                  Track an Existing Complaint
                </h3>
                <p className="mt-2.5 text-[14px] leading-[1.62] text-[var(--text-secondary)]">
                  Check current progress and shared updates using your personal tracking link or
                  reference number and email.
                </p>
              </div>
              <div className="mt-6">
                <a
                  href={links.trackComplaintUrl}
                  className="group inline-flex min-h-11 w-full items-center justify-between gap-2 rounded-[10px] border border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)]/60 px-4 py-2.5 text-[14px] font-medium text-[var(--brand-pine)] transition-[border-color,background-color] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-[var(--brand-pine)] hover:bg-[var(--brand-pine-tint)] sm:w-auto sm:justify-start"
                >
                  <span>Track Complaint Status</span>
                  <ArrowIcon />
                </a>
              </div>
            </article>

            {/* Feedback — Warm Architectural Stone + Heritage Brass Editorial Accent */}
            <article className="flex flex-1 flex-col justify-between rounded-[16px] border border-[var(--brand-brass-border)]/80 bg-[var(--bg-subtle)] p-6 transition-[border-color,background-color] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-[var(--brand-brass)]/70 sm:p-7">
              <div>
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] border border-[var(--brand-brass-border)] bg-[var(--brand-brass-tint)] text-[var(--brand-brass-ink)]"
                  >
                    <svg
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.5}
                      className="h-[18px] w-[18px]"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M10 3.25l1.82 3.85 4.18.55-3.05 2.9.76 4.2L10 12.75l-3.71 2 .76-4.2-3.05-2.9 4.18-.55L10 3.25Z"
                      />
                    </svg>
                  </span>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-ink)] tabular-nums">
                    03 · Compliments &amp; Suggestions
                  </p>
                </div>

                <h3 className="font-editorial mt-4 text-[1.25rem] leading-[1.25] font-medium tracking-[-0.01em] text-[var(--text-primary)] sm:text-[1.375rem]">
                  Share Guest Feedback
                </h3>
                <p className="mt-2.5 text-[14px] leading-[1.62] text-[var(--text-secondary)]">
                  Leave a compliment, suggestion, or reflection on your stay&mdash;recorded for
                  Management review, with your details or anonymously.
                </p>
              </div>
              <div className="mt-5">
                <a
                  href={links.shareFeedbackUrl}
                  className="group inline-flex min-h-11 w-full items-center justify-between gap-2 border-t border-[var(--brand-brass-border)]/75 pt-3 text-[14px] font-semibold text-[var(--brand-pine)] transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:text-[var(--brand-pine-hover)] sm:w-auto sm:justify-start sm:border-t-0 sm:py-2 sm:underline sm:decoration-[var(--brand-brass)] sm:decoration-[1.5px] sm:underline-offset-4 sm:hover:decoration-[var(--brand-pine)]"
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
