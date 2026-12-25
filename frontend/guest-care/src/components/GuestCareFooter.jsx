import { BrandLogo } from "@shared/components/BrandLogo.jsx";

export function GuestCareFooter({ links }) {
  return (
    <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] pt-12 pb-8 lg:pt-14 lg:pb-10">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 border-b border-[var(--border-hairline)] pb-10 md:grid-cols-12">
          <div className="md:col-span-6">
            <div className="flex items-center gap-3">
              <BrandLogo size="sm" alt="Peniel Serviced Apartments" />
              <span className="text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                Peniel Serviced Apartments
              </span>
            </div>
            <p className="font-editorial mt-4 text-[17px] italic leading-relaxed text-[var(--text-secondary)]">
              We make a home for you.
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
                  className="inline-flex min-h-11 items-center text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)] xl:min-h-9"
                >
                  Submit a Complaint
                </a>
              </li>
              <li>
                <a
                  href={links.trackComplaintUrl}
                  className="inline-flex min-h-11 items-center text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)] xl:min-h-9"
                >
                  Track a Complaint
                </a>
              </li>
              <li>
                <a
                  href={links.shareFeedbackUrl}
                  className="inline-flex min-h-11 items-center text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)] xl:min-h-9"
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
                  className="inline-flex min-h-11 items-center text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)] xl:min-h-9"
                >
                  Guest Care Services
                </a>
              </li>
              <li>
                <a
                  href="#hospitality"
                  className="inline-flex min-h-11 items-center text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)] xl:min-h-9"
                >
                  Hospitality at Peniel
                </a>
              </li>
              <li>
                <a
                  href="#commitments"
                  className="inline-flex min-h-11 items-center text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)] xl:min-h-9"
                >
                  Our Care Principles
                </a>
              </li>
              <li>
                <a
                  href="#assistance"
                  className="inline-flex min-h-11 items-center text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)] xl:min-h-9"
                >
                  Additional Assistance
                </a>
              </li>
            </ul>
          </nav>
        </div>

        <div className="flex flex-col items-start justify-between gap-2 pt-6 text-[12px] text-[var(--text-tertiary)] sm:flex-row sm:items-center">
          <p>&copy; {new Date().getFullYear()} Peniel Serviced Apartments. All rights reserved.</p>
          <a
            href={links.staffLoginUrl}
            rel="nofollow"
            className="inline-flex min-h-11 items-center text-[12px] font-normal text-[var(--text-tertiary)] underline-offset-4 transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)] hover:underline xl:min-h-9"
          >
            Staff Login
          </a>
        </div>
      </div>
    </footer>
  );
}
