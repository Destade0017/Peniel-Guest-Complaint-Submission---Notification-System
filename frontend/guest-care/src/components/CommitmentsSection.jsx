const COMMITMENTS = Object.freeze([
  {
    index: "01",
    title: "Attentive Listening",
    description:
      "Complaints and feedback are recorded securely for review and follow-up rather than relying on informal handovers.",
  },
  {
    index: "02",
    title: "Structured Assistance",
    description:
      "Management reviews submitted complaints and assigns them to the responsible Peniel department, where teams work on the matter and record resolutions.",
  },
  {
    index: "03",
    title: "Continuous Improvement",
    description:
      "Guest compliments, suggestions, and stay reflections are reviewed separately so recurring insights help refine everyday hospitality.",
  },
]);

export function CommitmentsSection() {
  return (
    <section
      id="commitments"
      aria-labelledby="commitments-heading"
      className="scroll-mt-20 bg-[var(--bg-guest-canvas)] py-16 sm:py-20 lg:py-24"
    >
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-14 lg:px-8">
        <div className="lg:col-span-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-ink)] tabular-nums">
            03 · Our Care Principles
          </p>
          <h2
            id="commitments-heading"
            className="font-editorial mt-2.5 text-[1.75rem] leading-[1.14] font-normal tracking-[-0.02em] text-[var(--text-primary)] sm:text-[2.25rem]"
          >
            Built Around Clear Follow-Up
          </h2>
          <div aria-hidden="true" className="mt-5 h-px w-10 bg-[var(--brand-brass)]" />
          <p className="mt-4 max-w-[34ch] text-[15px] leading-[1.64] text-[var(--text-secondary)]">
            Three practical standards that guide how Peniel Guest Care handles every guest report
            and reflection.
          </p>
        </div>

        <ol className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-strong)]/85 lg:col-span-8">
          {COMMITMENTS.map((item) => (
            <li
              key={item.index}
              className="grid grid-cols-1 gap-3 py-7 sm:grid-cols-[4.5rem_1fr] sm:items-baseline sm:gap-6 sm:py-8"
            >
              <span className="font-editorial text-[2rem] leading-none font-normal tracking-[-0.02em] text-[var(--brand-brass-ink)] tabular-nums sm:text-[2.375rem]">
                {item.index}
              </span>
              <div>
                <h3 className="font-editorial text-[1.375rem] leading-[1.24] font-medium tracking-[-0.015em] text-[var(--text-primary)] sm:text-[1.5rem]">
                  {item.title}
                </h3>
                <p className="mt-2.5 max-w-[54ch] text-[15px] leading-[1.66] text-[var(--text-secondary)]">
                  {item.description}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
