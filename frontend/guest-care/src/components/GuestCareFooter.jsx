import { BrandLogo } from "@shared/components/BrandLogo.jsx";

export function AssistanceStrip() {
  return (
    <section
      id="assistance"
      aria-labelledby="assistance-heading"
      className="scroll-mt-20 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] py-10 sm:py-12 lg:py-14"
    >
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-6 px-4 sm:px-6 md:grid-cols-12 md:items-start md:gap-10 lg:px-8">
        <div className="md:col-span-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-ink)]">
            Additional Assistance
          </p>
          <h2
            id="assistance-heading"
            className="font-editorial mt-2 text-[1.625rem] leading-[1.16] font-normal tracking-[-0.02em] text-[var(--text-primary)] sm:text-[1.875rem]"
          >
            In-Stay &amp; Online Support
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 sm:gap-8 md:col-span-7">
          <div className="border-l-2 border-[var(--brand-brass)] pl-4">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-primary)]">
              In-Person Assistance
            </h3>
            <p className="mt-1.5 text-[14.5px] leading-[1.62] text-[var(--text-secondary)]">
              For immediate physical assistance inside your apartment, please speak with Peniel
              Front Desk directly.
            </p>
          </div>

          <div className="border-l-2 border-[var(--border-strong)] pl-4">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-primary)]">
              Online Follow-Up
            </h3>
            <p className="mt-1.5 text-[14.5px] leading-[1.62] text-[var(--text-secondary)]">
              For formal logging, status tracking, or written feedback, continue through the Peniel
              Guest Care Portal.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function GuestCareFooter({ links }) {
  return (
    <footer className="pine-surface bg-[var(--brand-pine-active)] pt-12 pb-8 text-[var(--bg-guest-canvas)] sm:pt-14 sm:pb-10">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-6">
            <div className="flex items-center gap-3.5">
              <span className="inline-flex shrink-0 items-center rounded-[10px] bg-[var(--bg-guest-canvas)] px-2.5 py-1">
                <BrandLogo size="sm" alt="Peniel Apartments" />
              </span>
              <div className="leading-tight">
                <p className="text-[14.5px] font-semibold tracking-[-0.015em] text-[var(--text-on-brand)]">
                  Peniel Apartments
                </p>
                <p className="text-[11px] font-medium tracking-[0.02em] text-[var(--bg-guest-canvas)]/72">
                  Guest Care
                </p>
              </div>
            </div>

            <div
              aria-hidden="true"
              className="mt-5 h-px w-10 bg-[var(--brand-brass-on-dark)]/80"
            />
            <p className="font-editorial mt-4 text-[1.375rem] italic leading-snug text-[var(--text-on-brand)] sm:text-[1.5rem]">
              We make a home for you.
            </p>
          </div>

          <nav aria-label="Guest Care" className="md:col-span-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-on-dark)]">
              Guest Care
            </p>
            <ul className="mt-3 space-y-0.5 text-[14px]">
              <li>
                <a
                  href={links.submitComplaintUrl}
                  className="inline-flex min-h-11 items-center text-[var(--bg-guest-canvas)]/86 transition-colors duration-[var(--duration-fast)] hover:text-white"
                >
                  Submit a Complaint
                </a>
              </li>
              <li>
                <a
                  href={links.trackComplaintUrl}
                  className="inline-flex min-h-11 items-center text-[var(--bg-guest-canvas)]/86 transition-colors duration-[var(--duration-fast)] hover:text-white"
                >
                  Track a Complaint
                </a>
              </li>
              <li>
                <a
                  href={links.shareFeedbackUrl}
                  className="inline-flex min-h-11 items-center text-[var(--bg-guest-canvas)]/86 transition-colors duration-[var(--duration-fast)] hover:text-white"
                >
                  Share Feedback
                </a>
              </li>
            </ul>
          </nav>

          <nav aria-label="Page guide" className="md:col-span-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-on-dark)]">
              Guide
            </p>
            <ul className="mt-3 space-y-0.5 text-[14px]">
              <li>
                <a
                  href="#care-actions"
                  className="inline-flex min-h-11 items-center text-[var(--bg-guest-canvas)]/86 transition-colors duration-[var(--duration-fast)] hover:text-white"
                >
                  Guest Care Services
                </a>
              </li>
              <li>
                <a
                  href="#assistance"
                  className="inline-flex min-h-11 items-center text-[var(--bg-guest-canvas)]/86 transition-colors duration-[var(--duration-fast)] hover:text-white"
                >
                  In-Stay Assistance
                </a>
              </li>
              <li>
                <a
                  href="#top"
                  className="inline-flex min-h-11 items-center text-[var(--bg-guest-canvas)]/86 transition-colors duration-[var(--duration-fast)] hover:text-white"
                >
                  Back to Top
                </a>
              </li>
            </ul>
          </nav>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-white/15 pt-6 text-[12px] text-[var(--bg-guest-canvas)]/75 sm:flex-row sm:items-center">
          <p>&copy; {new Date().getFullYear()} Peniel Apartments. All rights reserved.</p>
          <a
            href={links.staffLoginUrl}
            rel="nofollow"
            className="inline-flex min-h-11 items-center text-[12px] font-normal text-[var(--bg-guest-canvas)]/75 underline-offset-4 transition-colors duration-[var(--duration-fast)] hover:text-white hover:underline"
          >
            Staff Login
          </a>
        </div>
      </div>
    </footer>
  );
}
