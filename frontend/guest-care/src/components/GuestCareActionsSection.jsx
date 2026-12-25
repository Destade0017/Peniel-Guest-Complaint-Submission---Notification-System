import { ArrowIcon } from "./ArrowIcon.jsx";

export function GuestCareActionsSection({ links }) {
  return (
    <section
      id="care-actions"
      aria-labelledby="care-actions-heading"
      className="scroll-mt-20 border-t border-[var(--border-hairline)] py-14 sm:py-20 lg:py-22"
    >
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="border-b border-[var(--border-hairline)] pb-6">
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

        <div className="mt-8 grid grid-cols-1 gap-6 lg:mt-10 lg:grid-cols-12 lg:gap-8">
          {/* Dominant Primary Action */}
          <article className="flex flex-col justify-between rounded-[12px] border border-[var(--border-strong)] border-l-[3px] border-l-[var(--brand-pine)] bg-[var(--bg-elevated)] p-6 sm:p-8 lg:col-span-7 lg:p-10">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-ink)]">
                Primary Action · Report a Concern
              </p>
              <h3 className="font-editorial mt-3 text-[1.5rem] leading-[1.2] font-medium tracking-[-0.015em] text-[var(--text-primary)] sm:text-[1.75rem]">
                Submit a Complaint
              </h3>
              <p className="mt-3.5 max-w-[54ch] text-[15px] leading-[1.65] text-[var(--text-secondary)]">
                Let us know about a maintenance issue, housekeeping matter, billing question, or
                any part of your stay that requires attention. Your complaint is recorded securely
                for Management review and confirmed by email.
              </p>

              <p className="mt-6 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-t border-[var(--border-hairline)] pt-5 text-[13px] text-[var(--text-tertiary)]">
                <span>Unique reference number</span>
                <span aria-hidden="true">·</span>
                <span>Confirmation email</span>
                <span aria-hidden="true">·</span>
                <span>Personal tracking link</span>
              </p>
            </div>

            <div className="mt-8">
              <a
                href={links.submitComplaintUrl}
                className="group inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-[10px] bg-[var(--brand-pine)] px-6 py-3 text-[15px] font-medium text-[var(--text-on-brand)] transition-[background-color,transform] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:bg-[var(--brand-pine-hover)] active:scale-[0.985] sm:w-auto"
              >
                <span>Submit a Complaint</span>
                <ArrowIcon />
              </a>
            </div>
          </article>

          {/* Secondary Companion Pathways */}
          <div className="flex flex-col gap-6 md:grid md:grid-cols-2 lg:col-span-5 lg:flex lg:flex-col">
            <article className="flex flex-1 flex-col justify-between rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-6 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-[var(--border-strong)] sm:p-7">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-tertiary)] tabular-nums">
                  02 · Status &amp; Updates
                </p>
                <h3 className="font-editorial mt-2.5 text-[1.25rem] leading-[1.25] font-medium tracking-[-0.01em] text-[var(--text-primary)] sm:text-[1.375rem]">
                  Track an Existing Complaint
                </h3>
                <p className="mt-2.5 text-[14px] leading-[1.62] text-[var(--text-secondary)]">
                  View the current status of a complaint and any updates shared with you using your
                  personal tracking link or your reference number and email address.
                </p>
              </div>
              <div className="mt-5">
                <a
                  href={links.trackComplaintUrl}
                  className="group inline-flex min-h-11 items-center gap-1.5 py-2 text-[14px] font-medium text-[var(--brand-pine)] underline decoration-[var(--brand-pine-border)] underline-offset-4 transition-colors duration-[var(--duration-fast)] hover:decoration-[var(--brand-pine)]"
                >
                  <span>Track Complaint Status</span>
                  <ArrowIcon />
                </a>
              </div>
            </article>

            <article className="flex flex-1 flex-col justify-between rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-6 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-[var(--border-strong)] sm:p-7">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-tertiary)] tabular-nums">
                  03 · Compliments &amp; Suggestions
                </p>
                <h3 className="font-editorial mt-2.5 text-[1.25rem] leading-[1.25] font-medium tracking-[-0.01em] text-[var(--text-primary)] sm:text-[1.375rem]">
                  Share Guest Feedback
                </h3>
                <p className="mt-2.5 text-[14px] leading-[1.62] text-[var(--text-secondary)]">
                  Send a compliment, share a suggestion, or leave a note about your stay. Feedback
                  is recorded for Management review and may be submitted with your details or
                  anonymously.
                </p>
              </div>
              <div className="mt-5">
                <a
                  href={links.shareFeedbackUrl}
                  className="group inline-flex min-h-11 items-center gap-1.5 py-2 text-[14px] font-medium text-[var(--brand-pine)] underline decoration-[var(--brand-pine-border)] underline-offset-4 transition-colors duration-[var(--duration-fast)] hover:decoration-[var(--brand-pine)]"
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

