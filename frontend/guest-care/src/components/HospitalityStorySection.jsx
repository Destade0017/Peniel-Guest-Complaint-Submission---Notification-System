import { GUEST_CARE_MEDIA } from "../config/mediaAssets.js";

export function HospitalityStorySection() {
  const bedroomMedia = GUEST_CARE_MEDIA.hospitalityBedroom;

  return (
    <section
      id="hospitality"
      aria-labelledby="hospitality-heading"
      className="scroll-mt-20 border-y border-[var(--border-hairline)] bg-[var(--bg-subtle)] py-16 sm:py-20 lg:py-24"
    >
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:items-center lg:gap-14 lg:px-8">
        <figure className="lg:col-span-7">
          <div className="overflow-hidden rounded-[14px] border border-[var(--border-strong)]/70 bg-[var(--bg-elevated)] shadow-[var(--shadow-md)]">
            <picture className="block">
              <source srcSet={bedroomMedia.webp} type="image/webp" />
              <img
                src={bedroomMedia.fallback}
                alt={bedroomMedia.alt}
                width={bedroomMedia.width}
                height={bedroomMedia.height}
                loading="lazy"
                decoding="async"
                className="aspect-[3/2] w-full object-cover object-center"
              />
            </picture>
          </div>
          <figcaption className="mt-3 flex items-center gap-2 text-[11.5px] leading-snug text-[var(--text-tertiary)]">
            <span aria-hidden="true" className="h-px w-4 shrink-0 bg-[var(--brand-brass)]" />
            <span>
              Illustrative hospitality imagery · Not a photograph of Peniel Serviced Apartments
            </span>
          </figcaption>
        </figure>

        <div className="lg:col-span-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-brass-ink)] tabular-nums">
            02 · Hospitality at Peniel
          </p>
          <h2
            id="hospitality-heading"
            className="font-editorial mt-3 text-[1.75rem] leading-[1.14] font-normal tracking-[-0.02em] text-[var(--text-primary)] sm:text-[2.25rem] lg:text-[2.5rem]"
          >
            Thoughtful hospitality includes listening when something falls short.
          </h2>

          <div className="mt-5 max-w-[48ch] space-y-4">
            <p className="text-[15.5px] leading-[1.7] text-[var(--text-secondary)]">
              A restful stay is built on quiet reliability&mdash;well-kept apartments, attentive
              service, and clear communication whenever something interrupts your comfort.
            </p>
            <p className="text-[15.5px] leading-[1.7] text-[var(--text-secondary)]">
              Peniel Guest Care brings complaint reporting, status tracking, and guest feedback
              into one clear place so every submission is recorded securely for review and
              follow-up.
            </p>
          </div>

          <div className="mt-8 border-t border-[var(--border-strong)]/80 pt-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-tertiary)]">
              Our Residence Blocks
            </p>
            <p className="mt-1.5 text-[15px] font-medium tracking-[-0.01em] text-[var(--text-primary)]">
              Elim · Bethany · Ebenezer
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
