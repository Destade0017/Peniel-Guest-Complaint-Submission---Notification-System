import penielLogoUrl from "@shared/assets/peniel-logo.png";

const SIZE_STYLES = Object.freeze({
  compact: {
    frame: "h-8 w-[44px]",
    img: "h-[58px] w-auto max-w-none -translate-x-[2px]",
  },
  header: {
    frame: "h-8 w-[64px] sm:h-9 sm:w-[84px]",
    img: "h-[74px] w-auto max-w-none -translate-x-[3px] sm:h-[96px] sm:-translate-x-[4px] sm:-translate-y-[1px]",
  },
  sm: {
    frame: "h-9 w-[84px]",
    img: "h-[96px] w-auto max-w-none -translate-x-[4px] -translate-y-[1px]",
  },
  md: {
    frame: "h-11 w-[104px]",
    img: "h-[118px] w-auto max-w-none -translate-x-[5px] -translate-y-[1px]",
  },
  lg: {
    frame: "h-16 w-[156px]",
    img: "h-[176px] w-auto max-w-none -translate-x-[7px] -translate-y-[2px]",
  },
});

/**
 * Staff Portal brand mark rendering the official Peniel logo asset
 * (frontend/shared/src/assets/peniel-logo.png) at calibrated framing scales
 * for the desktop sidebar, 56px compact rail, tablet top bar, and auth screens.
 */
export function StaffBrandMark({
  size = "md",
  alt = "Peniel Apartments",
  darkRail = false,
  className = "",
}) {
  const cfg = SIZE_STYLES[size] || SIZE_STYLES.md;
  const isDecorative = !alt;
  const hasBaseDisplay =
    /(?:^|\s)(?:hidden|block|inline|inline-block|flex|inline-flex|grid|inline-grid)(?=\s|$)/.test(
      className
    );

  return (
    <span
      aria-hidden={isDecorative ? "true" : undefined}
      className={[
        hasBaseDisplay ? "" : "inline-flex",
        "shrink-0 items-center justify-center overflow-hidden select-none",
        darkRail ? "rounded-[7px] bg-[var(--bg-elevated)]" : "",
        cfg.frame,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <img
        src={penielLogoUrl}
        alt={isDecorative ? "" : alt}
        decoding="async"
        className={["shrink-0 object-contain select-none", cfg.img].join(" ")}
      />
    </span>
  );
}
