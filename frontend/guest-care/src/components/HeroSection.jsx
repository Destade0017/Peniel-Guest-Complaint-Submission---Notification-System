import { ArrowIcon } from "./ArrowIcon.jsx";

const MONOGRAPH_STAGES = Object.freeze([
  {
    index: "01",
    title: "Logged on Submission",
    description:
      "Every complaint is saved with a unique reference number and an email confirmation containing your tracking link.",
  },
  {
    index: "02",
    title: "Reviewed & Assigned",
    description:
      "Management reviews incoming complaints and assigns them to the appropriate Peniel department.",
  },
  {
    index: "03",
    title: "Status Visibility",
    description:
      "Check complaint progress and shared updates using your personal tracking link or reference and email lookup.",
  },
]);

export function HeroSection({ links }) {
  return (
    <section
      id="hero"
      aria-labelledby="hero-heading"
      className="pt-10 pb-14 sm:pt-14 sm:pb-20 lg:pt-24 lg:pb-24"
    >
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:items-start lg:gap-12 lg:px-8">
        <div className="lg:col-span-7 lg:pt-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-ink)]">
            Peniel Serviced Apartments · Guest Care
          </p>
          <div aria-hidden="true" className="mt-4 h-px w-10 bg-[var(--brand-brass)]" />

          <h1
            id="hero-heading"
            className="font-editorial mt-5 max-w-[14ch] text-[2.25rem] leading-[1.08] font-normal tracking-[-0.025em] text-[var(--text-primary)] sm:text-[3rem] lg:text-[3.75rem]"
          >
            Every stay deserves quiet attention.
          </h1>

          <p className="mt-6 max-w-[52ch] text-[16px] leading-[1.65] tracking-[-0.005em] text-[var(--text-secondary)] sm:text-[17px]">
            If anything in your apartment or during your stay needs attention, Peniel Guest Care
            gives you a direct way to reach our team&mdash;with your request recorded securely for
            review and follow-up.
          </p>

          <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-6">
            <a
              href={links.submitComplaintUrl}
              className="group inline-flex min-h-12 items-center justify-center gap-2.5 rounded-[10px] bg-[var(--brand-pine)] px-6 py-3 text-[15px] font-medium text-[var(--text-on-brand)] transition-[background-color,transform] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:bg-[var(--brand-pine-hover)] active:scale-[0.985]"
            >
              <span>Submit a Complaint</span>
              <ArrowIcon />
            </a>

            <a
              href={links.trackComplaintUrl}
              className="group inline-flex min-h-11 items-center justify-center gap-1.5 py-2 text-[15px] font-medium text-[var(--brand-pine)] underline decoration-[var(--brand-pine-border)] underline-offset-4 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:decoration-[var(--brand-pine)] sm:justify-start"
            >
              <span>Track an existing complaint</span>
              <ArrowIcon />
            </a>
          </div>
        </div>

        <aside
          aria-label="How Guest Care works"
          className="pine-surface rounded-[12px] border border-[var(--brand-pine-active)] bg-[var(--brand-pine)] p-6 text-[var(--bg-guest-canvas)] sm:p-8 lg:col-span-5 lg:p-9"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--brand-brass-border)]">
            <span>Residential Guest Care</span>
            <span>Elim · Bethany · Ebenezer</span>
          </div>

          <div className="mt-5 border-t border-white/15 pt-6">
            <p className="font-editorial text-[22px] leading-[1.3] font-normal tracking-[-0.015em] text-[var(--bg-guest-canvas)] sm:text-[24px]">
              A clear, attentive path from first report to follow-up.
            </p>
          </div>

          <ol className="mt-7 divide-y divide-white/15 border-t border-white/15">
            {MONOGRAPH_STAGES.map((stage) => (
              <li key={stage.index} className="grid grid-cols-[2.25rem_1fr] gap-3 py-4.5 first:pt-5 last:pb-1">
                <span className="pt-0.5 text-[12px] font-semibold tracking-[0.06em] text-[var(--brand-brass-border)] tabular-nums">
                  {stage.index}
                </span>
                <div>
                  <p className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--bg-guest-canvas)]">
                    {stage.title}
                  </p>
                  <p className="mt-1 text-[13.5px] leading-[1.58] text-[var(--bg-guest-canvas)]/82">
                    {stage.description}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </section>
  );
}
