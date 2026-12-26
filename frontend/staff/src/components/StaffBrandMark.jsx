const SIZE_STYLES = Object.freeze({
  sm: {
    box: "h-8 w-8 rounded-[8px]",
    letter: "text-[16px] leading-none",
    bar: "h-[2px] w-3.5 mt-[2px]",
  },
  md: {
    box: "h-10 w-10 rounded-[9px]",
    letter: "text-[20px] leading-none",
    bar: "h-[2px] w-4 mt-[2px]",
  },
  lg: {
    box: "h-11 w-11 rounded-[10px]",
    letter: "text-[22px] leading-none",
    bar: "h-[2px] w-5 mt-[3px]",
  },
});

/**
 * Staff-specific Peniel Navy "P" monogram with Muted Gold underline,
 * matching the approved New ui designs/ Staff Portal references (D1–D5).
 * Leaves shared BrandLogo.jsx and peniel-logo.png untouched for Guest Portal and Guest Care.
 */
export function StaffBrandMark({
  size = "md",
  alt = "Peniel Serviced Apartments",
  darkRail = false,
  className = "",
}) {
  const cfg = SIZE_STYLES[size] || SIZE_STYLES.md;
  const isDecorative = !alt;

  return (
    <span
      role={isDecorative ? undefined : "img"}
      aria-label={isDecorative ? undefined : alt}
      aria-hidden={isDecorative ? "true" : undefined}
      className={[
        "inline-flex shrink-0 flex-col items-center justify-center bg-[var(--staff-navy,#162b49)] font-semibold text-white select-none",
        darkRail
          ? "border border-white/20"
          : "border border-[var(--staff-gold-ink,#7a5612)]/45 shadow-[var(--shadow-xs)]",
        cfg.box,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span aria-hidden="true" className={["tracking-[-0.02em]", cfg.letter].join(" ")}>
        P
      </span>
      <span
        aria-hidden="true"
        className={["rounded-full bg-[var(--staff-gold,#9a6e1c)]", cfg.bar].join(" ")}
      />
    </span>
  );
}
