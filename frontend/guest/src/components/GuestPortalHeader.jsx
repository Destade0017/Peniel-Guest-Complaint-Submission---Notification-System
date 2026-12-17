import { BrandLogo } from "@shared/components/BrandLogo.jsx";

const NAV_ITEMS = Object.freeze([
  { key: "submit", label: "Submit Complaint" },
  { key: "track", label: "Track Complaint" },
  { key: "feedback", label: "Share Feedback" },
]);

export function GuestPortalHeader({
  activeRoute = "submit",
  onNavigateHome,
  onNavigateFeedback,
  onNavigateTrack,
}) {
  const handlers = {
    submit: onNavigateHome,
    track: onNavigateTrack,
    feedback: onNavigateFeedback,
  };

  return (
    <header className="sticky top-0 z-30 glass-nav">
      <div className="mx-auto w-full max-w-3xl md:flex md:h-16 md:items-center md:justify-between md:gap-4 md:px-6">
        {/* Brand row (single column on mobile; left-aligned in 64px bar on md+) */}
        <div className="flex min-w-0 items-center px-4 py-2 md:px-0 md:py-0">
          <button
            type="button"
            onClick={onNavigateHome}
            className="flex min-w-0 items-center gap-2.5 rounded-lg py-0.5 text-left cursor-pointer focus-visible:outline-2"
          >
            <BrandLogo size="sm" alt="Peniel Serviced Apartments" />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                Peniel Serviced Apartments
              </span>
              <span className="block truncate text-[11px] font-medium text-[var(--text-tertiary)]">
                Guest Care Portal
              </span>
            </span>
          </button>
        </div>

        {/* Navigation: horizontally scrollable single-row pill strip (<768px), inline right-aligned (>=768px) */}
        <nav
          aria-label="Guest portal navigation"
          className="guest-nav-scroll flex flex-nowrap items-center gap-1.5 overflow-x-auto border-t border-[var(--border-hairline)]/80 px-4 py-1.5 snap-x snap-proximity scroll-px-4 md:overflow-visible md:border-t-0 md:px-0 md:py-0"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeRoute === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={handlers[item.key]}
                className={[
                  "min-h-10 shrink-0 snap-start whitespace-nowrap rounded-full px-3.5 py-2 text-[13px] font-medium cursor-pointer transition-[background-color,color,box-shadow] duration-[var(--duration-fast)] ease-[var(--ease-out)] md:min-h-9 md:rounded-[10px] md:px-3 md:py-1.5",
                  isActive
                    ? "bg-[var(--bg-elevated)] text-[var(--brand-pine)] shadow-[var(--shadow-xs)] ring-1 ring-[var(--border-hairline)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
