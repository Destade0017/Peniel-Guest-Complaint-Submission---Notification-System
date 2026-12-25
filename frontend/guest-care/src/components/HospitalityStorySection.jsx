export function HospitalityStorySection() {
  return (
    <section
      id="hospitality"
      aria-labelledby="hospitality-heading"
      className="scroll-mt-20 border-y border-[var(--border-hairline)] bg-[var(--bg-subtle)] py-14 sm:py-20 lg:py-24"
    >
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-14 lg:px-8">
        <div className="flex flex-col justify-between lg:col-span-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-ink)] tabular-nums">
              02 · Hospitality at Peniel
            </p>
            <h2
              id="hospitality-heading"
              className="font-editorial mt-3 max-w-[16ch] text-[1.75rem] leading-[1.14] font-normal tracking-[-0.02em] text-[var(--text-primary)] sm:text-[2.25rem] lg:text-[2.5rem]"
            >
              Thoughtful hospitality includes listening when something falls short.
            </h2>
          </div>

          <div className="mt-8 border-t border-[var(--border-strong)]/80 pt-5 lg:mt-12">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-tertiary)]">
              Residential Blocks
            </p>
            <p className="mt-1.5 text-[15px] font-medium tracking-[-0.01em] text-[var(--text-primary)]">
              Elim · Bethany · Ebenezer
            </p>
          </div>
        </div>

        <div className="space-y-5 lg:col-span-7 lg:max-w-[58ch] lg:pt-7">
          <p className="text-[15.5px] leading-[1.72] text-[var(--text-secondary)] sm:text-[16.5px]">
            A restful stay is built on quiet reliability&mdash;well-kept apartments, attentive
            service, and clear communication. When anything interrupts your comfort, you should
            have a simple, dependable way to let us know.
          </p>
          <p className="text-[15.5px] leading-[1.72] text-[var(--text-secondary)] sm:text-[16.5px]">
            Peniel Guest Care brings complaint reporting, progress tracking, and guest feedback
            into one clear place for residents and guests of Peniel Serviced Apartments. Every
            submission is recorded securely for review and follow-up so your voice reaches the
            right team.
          </p>
        </div>
      </div>
    </section>
  );
}
