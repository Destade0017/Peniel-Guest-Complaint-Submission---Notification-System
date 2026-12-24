import { PORTAL_LINKS } from "./config/portalLinks.js";

export default function GuestCareApp({ links = PORTAL_LINKS }) {
  return (
    <div className="min-h-screen bg-[var(--bg-guest-canvas)] text-[var(--text-primary)]">
      <main className="mx-auto max-w-2xl px-6 py-16">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--brand-brass-ink)]">
          Peniel Serviced Apartments
        </p>
        <h1 className="font-editorial mt-2 text-3xl font-normal text-[var(--text-primary)]">
          Peniel Guest Care
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          Temporary application scaffold for the standalone Guest Care landing page.
        </p>

        <nav aria-label="Guest care scaffold links" className="mt-8 flex flex-col gap-3 text-sm">
          <a href={links.submitComplaintUrl} className="text-[var(--brand-pine)] underline">
            Submit a Complaint
          </a>
          <a href={links.trackComplaintUrl} className="text-[var(--brand-pine)] underline">
            Track a Complaint
          </a>
          <a href={links.shareFeedbackUrl} className="text-[var(--brand-pine)] underline">
            Share Feedback
          </a>
        </nav>
      </main>

      <footer className="mx-auto max-w-2xl border-t border-[var(--border-hairline)] px-6 py-6 text-xs text-[var(--text-tertiary)] flex items-center justify-between gap-4">
        <span>&copy; {new Date().getFullYear()} Peniel Serviced Apartments</span>
        <a href={links.staffLoginUrl} rel="nofollow" className="hover:text-[var(--text-primary)]">
          Staff Login
        </a>
      </footer>
    </div>
  );
}
