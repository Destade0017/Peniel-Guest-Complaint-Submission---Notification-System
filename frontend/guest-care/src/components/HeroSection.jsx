import { HERO_MEDIA } from "../config/heroMedia.js";

export function HeroSection() {
  return (
    <section
      id="hero"
      aria-labelledby="hero-heading"
      className="pine-surface relative overflow-hidden bg-[var(--brand-pine-active)] text-[var(--text-on-brand)]"
    >
      <picture className="pointer-events-none absolute inset-0 block h-full w-full">
        <source srcSet={HERO_MEDIA.webp} type="image/webp" />
        <img
          src={HERO_MEDIA.fallback}
          alt={HERO_MEDIA.alt}
          width={HERO_MEDIA.width}
          height={HERO_MEDIA.height}
          loading="eager"
          fetchPriority="high"
          decoding="async"
          className="h-full w-full object-cover object-[68%_54%] sm:object-[58%_50%] lg:object-[60%_48%]"
        />
      </picture>

      {/* Subtle flat Editorial Dark Pine veil for crisp legibility without heavy gradients */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[rgba(18,46,36,0.66)] sm:bg-[rgba(18,46,36,0.62)]"
      />

      <div className="relative z-10 mx-auto flex min-h-[380px] max-w-[1200px] flex-col justify-end px-4 py-10 min-[390px]:min-h-[420px] sm:min-h-[460px] sm:justify-center sm:px-6 sm:py-16 md:min-h-[480px] lg:min-h-[520px] lg:px-8 xl:min-h-[540px]">
        <div className="max-w-[38rem]">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="h-px w-8 shrink-0 bg-[#f0dfc0]"
            />
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#f0dfc0]">
              Peniel Guest Care
            </p>
          </div>

          <h1
            id="hero-heading"
            className="font-editorial mt-4 max-w-[14ch] text-[2.125rem] leading-[1.06] font-normal tracking-[-0.025em] text-[var(--text-on-brand)] sm:mt-5 sm:text-[3rem] lg:text-[3.625rem]"
          >
            How may we assist you today?
          </h1>

          <p className="mt-4 max-w-[44ch] text-[15.5px] leading-[1.66] text-[var(--bg-guest-canvas)]/92 sm:mt-5 sm:text-[17px]">
            A direct guest care channel for Peniel Apartments&mdash;submit a concern, track an
            existing complaint, or share feedback about your stay.
          </p>
        </div>
      </div>
    </section>
  );
}
