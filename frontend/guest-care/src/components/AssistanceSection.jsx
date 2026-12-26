import { GUEST_CARE_MEDIA } from "../config/mediaAssets.js";
import { ArrowIcon } from "./ArrowIcon.jsx";

export function AssistanceSection({ links }) {
  const loungeMedia = GUEST_CARE_MEDIA.assistanceLounge;

  const rows = [
    {
      label: "Report a Stay Issue",
      linkText: "Submit a Complaint",
      href: links.submitComplaintUrl,
    },
    {
      label: "Already Have a Reference?",
      linkText: "Track Your Complaint",
      href: links.trackComplaintUrl,
    },
    {
      label: "Compliments & Suggestions",
      linkText: "Share Feedback",
      href: links.shareFeedbackUrl,
    },
  ];

  return (
    <section
      id="assistance"
      aria-labelledby="assistance-heading"
      className="pine-surface scroll-mt-20 bg-[var(--brand-pine-active)] py-16 text-[var(--bg-guest-canvas)] sm:py-20 lg:py-24"
    >
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:items-center lg:gap-14 lg:px-8">
        <figure className="lg:col-span-6">
          <div className="relative overflow-hidden rounded-[14px] border border-white/12 bg-[var(--text-primary)] shadow-[var(--shadow-lg)]">
            <picture className="block">
              <source srcSet={loungeMedia.webp} type="image/webp" />
              <img
                src={loungeMedia.fallback}
                alt={loungeMedia.alt}
                width={loungeMedia.width}
                height={loungeMedia.height}
                loading="lazy"
                decoding="async"
                className="aspect-[3/2] w-full object-cover object-center"
              />
            </picture>
            <div
              aria-hidden="true"
              className="lounge-evening-vignette pointer-events-none absolute inset-0"
            />
          </div>
        </figure>

        <div className="lg:col-span-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-border)] tabular-nums">
            04 · Additional Assistance
          </p>
          <h2
            id="assistance-heading"
            className="font-editorial mt-2.5 text-[1.75rem] leading-[1.14] font-normal tracking-[-0.02em] text-[var(--text-on-brand)] sm:text-[2.25rem] lg:text-[2.5rem]"
          >
            In-Stay &amp; Online Support
          </h2>

          <div className="mt-6 border-l-2 border-[var(--brand-brass-border)] pl-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--brand-brass-border)]">
              In-Person Assistance
            </p>
            <p className="mt-1 text-[14.5px] leading-[1.64] text-[var(--bg-guest-canvas)]/88">
              For immediate physical assistance inside your apartment, please speak with Peniel
              Front Desk directly.
            </p>
          </div>

          <p className="mt-5 text-[14.5px] leading-[1.64] text-[var(--bg-guest-canvas)]/82">
            For formal logging, status tracking, or written feedback, continue through the Peniel
            Guest Care Portal.
          </p>

          <div className="mt-7 divide-y divide-white/12 border-y border-white/15">
            {rows.map((row) => (
              <a
                key={row.href}
                href={row.href}
                className="group flex min-h-[56px] w-full items-center justify-between gap-4 py-3.5 transition-colors duration-[var(--duration-fast)] hover:bg-white/[0.04] sm:min-h-11 sm:py-3"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                  <span className="text-[12px] leading-snug text-[var(--bg-guest-canvas)]/72 sm:text-[13px] sm:text-[var(--bg-guest-canvas)]/75">
                    {row.label}
                  </span>
                  <span className="text-[15px] font-medium text-[var(--text-on-brand)] underline decoration-[var(--brand-brass-border)]/70 underline-offset-4 transition-colors duration-[var(--duration-fast)] group-hover:text-[var(--brand-brass-border)] group-hover:decoration-[var(--brand-brass-border)] sm:text-[14.5px]">
                    {row.linkText}
                  </span>
                </span>
                <ArrowIcon className="text-[var(--brand-brass-border)]" />
              </a>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
