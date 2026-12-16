export function GuestPortalHeader({
  activeRoute = "submit",
  hasStaffSession = false,
  onNavigateHome,
  onNavigateFeedback,
  onNavigateTrack,
  onNavigateStaff,
}) {
  return (
    <header className="sticky top-0 z-30 glass-nav">
      <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={onNavigateHome}
          className="flex items-center gap-2.5 text-left cursor-pointer rounded-lg py-1 focus-visible:outline-2"
        >
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--text-primary)] text-[13px] font-semibold tracking-tight text-[var(--bg-canvas)] shadow-[var(--shadow-xs)]"
          >
            P
          </span>
          <span className="leading-tight">
            <span className="block text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
              Peniel Serviced Apartments
            </span>
            <span className="block text-[11px] font-medium text-[var(--text-muted)]">
              Guest Care Portal
            </span>
          </span>
        </button>

        <nav
          aria-label="Guest portal navigation"
          className="flex flex-wrap items-center gap-1.5 sm:gap-2"
        >
          <button
            type="button"
            aria-current={activeRoute === "submit" ? "page" : undefined}
            onClick={onNavigateHome}
            className={[
              "min-h-9 rounded-[10px] px-3 py-1.5 text-[13px] font-medium cursor-pointer transition-[background-color,color] duration-150 ease-[var(--ease-out)]",
              activeRoute === "submit"
                ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-xs)] ring-1 ring-[var(--border-hairline)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            Submit Complaint
          </button>

          <button
            type="button"
            aria-current={activeRoute === "feedback" ? "page" : undefined}
            onClick={onNavigateFeedback}
            className={[
              "min-h-9 rounded-[10px] px-3 py-1.5 text-[13px] font-medium cursor-pointer transition-[background-color,color] duration-150 ease-[var(--ease-out)]",
              activeRoute === "feedback"
                ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-xs)] ring-1 ring-[var(--border-hairline)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            Share Feedback
          </button>

          <button
            type="button"
            aria-current={activeRoute === "track" ? "page" : undefined}
            onClick={onNavigateTrack}
            className={[
              "min-h-9 rounded-[10px] px-3 py-1.5 text-[13px] font-medium cursor-pointer transition-[background-color,color] duration-150 ease-[var(--ease-out)]",
              activeRoute === "track"
                ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-xs)] ring-1 ring-[var(--border-hairline)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            Track Complaint
          </button>

          <span
            aria-hidden="true"
            className="mx-0.5 hidden h-4 w-px bg-[var(--border-hairline)] sm:inline-block"
          />

          <button
            type="button"
            onClick={onNavigateStaff}
            aria-label={hasStaffSession ? "Open Staff Portal" : "Staff Portal"}
            className="min-h-9 rounded-[10px] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer transition-[background-color,color] duration-150 ease-[var(--ease-out)]"
          >
            Staff Portal
          </button>
        </nav>
      </div>
    </header>
  );
}
