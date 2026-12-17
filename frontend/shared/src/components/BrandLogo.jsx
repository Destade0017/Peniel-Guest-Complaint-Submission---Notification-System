import penielLogoUrl from "../assets/peniel-logo.png";

const SIZE_CLASSES = Object.freeze({
  sm: {
    frame: "h-9 w-[108px]",
    img: "h-[96px] w-auto max-w-none",
  },
  md: {
    frame: "h-11 w-[132px]",
    img: "h-[118px] w-auto max-w-none",
  },
  lg: {
    frame: "h-16 w-[196px]",
    img: "h-[176px] w-auto max-w-none",
  },
});

export function BrandLogo({
  size = "md",
  alt = "Peniel Serviced Apartments",
  className = "",
}) {
  const cfg = SIZE_CLASSES[size] || SIZE_CLASSES.md;

  return (
    <span
      className={[
        "inline-flex shrink-0 items-center justify-center overflow-hidden select-none",
        cfg.frame,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <img
        src={penielLogoUrl}
        alt={alt}
        decoding="async"
        className={["shrink-0 object-contain select-none", cfg.img].join(" ")}
      />
    </span>
  );
}
