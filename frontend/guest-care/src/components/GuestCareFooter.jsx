import { BrandLogo } from "@shared/components/BrandLogo.jsx";

export function GuestCareFooter({ links }) {
  return (
    <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-guest-canvas)] pt-14 pb-8 lg:pt-16 lg:pb-10">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-6">
            <div className="flex items-center gap-3">
              <BrandLogo size="sm" alt="Peniel Serviced Apartments" />
              <div className="leading-tight">
                <p className="text-[14.5px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                  Peniel Serviced Apartments
                </p>
                <p className="text-[11px] font-medium tracking-[0.02em] text-[var(--text-tertiary)]">
                  Guest Care
                </p>
              </div>
            </div>

            <div aria-hidden="true" className="mt-5 h-px w-10 bg-[var(--brand-brass)]" />
            <p className="font-editorial mt-4 text-[1.375rem] italic leading-snug text-[var(--brand-pine)] sm:text-[1.5rem]">
              We make a home for you.
            </p>
            <p className="mt-3 text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--text-tertiary)]">
              Elim · Bethany · Ebenezer
            </p>
          </div>

          <nav aria-label="Guest Care" className="md:col-span-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-tertiary)]">
              Guest Care
            </p>
            <ul className="mt-3 space-y-0.5 text-[14px]">
              <li>
                <a
                  href={links.submitComplaintUrl}
                  className="inline-flex min-h-11 items-center text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)]"
                >
                  Submit a Complaint
                </a>
              </li>
              <li>
                <a
                  href={links.trackComplaintUrl}
                  className="inline-flex min-h-11 items-center text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)]"
                >
                  Track a Complaint
                </a>
              </li>
              <li>
                <a
                  href={links.shareFeedbackUrl}
                  className="inline-flex min-h-11 items-center text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)]"
                >
                  Share Feedback
                </a>
              </li>
            </ul>
          </nav>

          <nav aria-label="Page guide" className="md:col-span-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-tertiary)]">
              Guide
            </p>
            <ul className="mt-3 space-y-0.5 text-[14px]">
              <li>
                <a
                  href="#care-actions"
                  className="inline-flex min-h-11 items-center text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)]"
                >
                  Guest Care Services
                </a>
              </li>
              <li>
                <a
                  href="#hospitality"
                  className="inline-flex min-h-11 items-center text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)]"
                >
                  Hospitality at Peniel
                </a>
              </li>
              <li>
                <a
                  href="#commitments"
                  className="inline-flex min-h-11 items-center text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)]"
                >
                  Our Care Principles
                </a>
              </li>
              <li>
                <a
                  href="#assistance"
                  className="inline-flex min-h-11 items-center text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)]"
                >
                  Additional Assistance
                </a>
              </li>
            </ul>
          </nav>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-[var(--border-hairline)] pt-6 text-[12px] text-[var(--text-tertiary)] sm:flex-row sm:items-center">
          <p>&copy; {new Date().getFullYear()} Peniel Serviced Apartments. All rights reserved.</p>
          <a
            href={links.staffLoginUrl}
            rel="nofollow"
            className="inline-flex min-h-11 items-center text-[12px] font-normal text-[var(--text-tertiary)] underline-offset-4 transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)] hover:underline"
          >
            Staff Login
          </a>
        </div>
      </div>
    </footer>
  );
}
