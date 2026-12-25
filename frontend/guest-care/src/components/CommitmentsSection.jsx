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
      className="scroll-mt-20 py-14 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-ink)] tabular-nums">
            03 · Our Care Principles
          </p>
          <h2
            id="commitments-heading"
            className="font-editorial mt-2.5 text-[1.75rem] leading-[1.14] font-normal tracking-[-0.02em] text-[var(--text-primary)] sm:text-[2.25rem]"
          >
            Built Around Clear Follow-Up
          </h2>
        </div>

        <ol className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-8 lg:mt-12 lg:gap-10">
          {COMMITMENTS.map((item) => (
            <li
              key={item.index}
              className="border-t border-[var(--border-strong)] pt-6"
            >
              <p className="text-[11px] font-semibold tracking-[0.12em] text-[var(--brand-brass-ink)] tabular-nums">
                {item.index}
              </p>
              <h3 className="font-editorial mt-3 text-[1.375rem] leading-[1.25] font-medium tracking-[-0.015em] text-[var(--text-primary)]">
                {item.title}
              </h3>
              <p className="mt-3 text-[15px] leading-[1.65] text-[var(--text-secondary)]">
                {item.description}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
