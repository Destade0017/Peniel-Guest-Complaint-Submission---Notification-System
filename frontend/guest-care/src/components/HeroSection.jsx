import { GUEST_CARE_MEDIA } from "../config/mediaAssets.js";
import { ArrowIcon } from "./ArrowIcon.jsx";

export function HeroSection({ links }) {
  const heroMedia = GUEST_CARE_MEDIA.hero;

  return (
    <section
      id="hero"
      aria-labelledby="hero-heading"
      className="pine-surface relative overflow-hidden bg-[var(--brand-pine-active)] text-[var(--text-on-brand)]"
    >
      <picture className="pointer-events-none absolute inset-0 block h-full w-full">
        <source srcSet={heroMedia.webp} type="image/webp" />
        <img
          src={heroMedia.fallback}
          alt={heroMedia.alt}
          width={heroMedia.width}
          height={heroMedia.height}
          fetchPriority="high"
          loading="eager"
          decoding="async"
          className="h-full w-full object-cover object-[72%_56%] sm:object-[58%_50%] lg:object-[62%_48%]"
        />
      </picture>

      <div aria-hidden="true" className="hero-editorial-scrim pointer-events-none absolute inset-0" />

      <div className="relative z-10 mx-auto flex min-h-[450px] max-w-[1200px] flex-col justify-end px-4 pt-14 pb-5 min-[360px]:pt-22 sm:min-h-[540px] sm:justify-between sm:px-6 sm:pt-12 sm:pb-9 md:min-h-[580px] lg:min-h-[630px] lg:px-8 lg:pt-14 lg:pb-10 xl:min-h-[670px]">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <span
            aria-hidden="true"
            className="hidden h-px w-6 shrink-0 bg-[var(--brand-brass-border)] min-[360px]:block sm:w-8"
          />
          <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--brand-brass-border)] min-[360px]:tracking-[0.055em] min-[375px]:text-[11px] min-[375px]:tracking-[0.09em] min-[412px]:tracking-[0.12em] sm:tracking-[0.18em]">
            Peniel Serviced Apartments · Guest Care
          </p>
        </div>

        <div className="mt-3 max-w-[38rem] sm:mt-10 lg:mt-16">
          <h1
            id="hero-heading"
            className="font-editorial max-w-[13ch] text-[2rem] leading-[1.06] font-normal tracking-[-0.025em] text-[var(--text-on-brand)] min-[360px]:text-[2.25rem] sm:text-[3.125rem] lg:text-[3.875rem] xl:text-[4.125rem]"
          >
            Every stay deserves quiet attention.
          </h1>

          <p className="mt-3 max-w-[44ch] text-[14.5px] leading-[1.6] text-[var(--bg-guest-canvas)]/92 min-[360px]:mt-4 min-[360px]:text-[15.5px] min-[360px]:leading-[1.64] sm:mt-5 sm:text-[17px]">
            A direct, attentive channel for guests of Peniel Serviced Apartments&mdash;report a
            stay concern, follow its progress, or share feedback with our team.
          </p>

          <div className="mt-5 flex flex-col items-stretch gap-2.5 min-[360px]:mt-6 min-[360px]:gap-3 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3.5">
            <a
              href={links.submitComplaintUrl}
              className="group inline-flex min-h-12 items-center justify-center gap-2.5 rounded-[10px] bg-[var(--bg-guest-canvas)] px-6 py-3 text-[15px] font-semibold text-[var(--brand-pine)] shadow-[var(--shadow-md)] transition-[background-color,transform] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:bg-white active:scale-[0.985]"
            >
              <span>Submit a Complaint</span>
              <ArrowIcon />
            </a>

            <a
              href={links.trackComplaintUrl}
              className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-[10px] border border-[var(--bg-guest-canvas)]/50 bg-[var(--brand-pine-active)]/55 px-5 py-3 text-[15px] font-medium text-[var(--text-on-brand)] transition-[background-color,border-color,transform] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-[var(--bg-guest-canvas)]/85 hover:bg-[var(--brand-pine-active)]/80 active:scale-[0.985]"
            >
              <span>Track a Complaint</span>
              <ArrowIcon />
            </a>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-white/15 pt-3.5 min-[360px]:mt-7 min-[360px]:pt-4 sm:mt-10">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--bg-guest-canvas)]/80">
            Elim · Bethany · Ebenezer
          </p>
        </div>
      </div>
    </section>
  );
}
