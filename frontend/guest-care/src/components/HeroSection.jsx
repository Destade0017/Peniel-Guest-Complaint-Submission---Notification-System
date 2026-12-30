export function HeroSection() {
  return (
    <section
      id="hero"
      aria-labelledby="hero-heading"
      className="border-b border-[var(--border-hairline)] bg-[var(--bg-guest-canvas)] py-10 sm:py-14 lg:py-16"
    >
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-8">
        <div className="lg:col-span-7">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="h-px w-8 shrink-0 bg-[var(--brand-brass)]"
            />
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-ink)]">
              Peniel Guest Care
            </p>
          </div>

          <h1
            id="hero-heading"
            className="font-editorial mt-4 max-w-[14ch] text-[2.125rem] leading-[1.08] font-normal tracking-[-0.025em] text-[var(--text-primary)] sm:mt-5 sm:text-[2.875rem] lg:text-[3.375rem]"
          >
            How may we assist you today?
          </h1>

          <p className="mt-4 max-w-[46ch] text-[15.5px] leading-[1.68] text-[var(--text-secondary)] sm:mt-5 sm:text-[16.5px]">
            A direct guest care channel for Peniel Apartments&mdash;submit a concern, track an
            existing complaint, or share feedback about your stay.
          </p>
        </div>

        <div className="lg:col-span-5">
          <div
            role="img"
            data-testid="hero-media-placeholder"
            aria-label="Reserved space for Peniel Apartments photography"
            className="flex aspect-[4/3] w-full rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 sm:aspect-[16/10] sm:p-5 lg:aspect-[4/3]"
          >
            <div className="flex flex-1 flex-col items-center justify-center rounded-[8px] border border-[var(--border-strong)]/70 px-6 py-8 text-center">
              <span
                aria-hidden="true"
                className="h-px w-8 bg-[var(--brand-brass)]"
              />
              <span
                aria-hidden="true"
                className="font-editorial mt-4 text-[1.25rem] italic leading-snug text-[var(--brand-pine)] sm:text-[1.375rem]"
              >
                Peniel Apartments
              </span>
              <span
                aria-hidden="true"
                className="mt-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--text-tertiary)]"
              >
                Property photography reserved
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
