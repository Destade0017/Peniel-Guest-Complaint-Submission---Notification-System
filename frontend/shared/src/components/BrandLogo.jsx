import penielLogoUrl from "../assets/peniel-logo.png";

const SIZE_CLASSES = Object.freeze({
  sm: "h-8 w-auto",
  md: "h-10 w-auto",
  lg: "h-14 w-auto",
});

export function BrandLogo({
  size = "md",
  alt = "Peniel Serviced Apartments",
  className = "",
}) {
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;

  return (
    <img
      src={penielLogoUrl}
      alt={alt}
      decoding="async"
      className={["shrink-0 object-contain select-none", sizeClass, className]
        .filter(Boolean)
        .join(" ")}
    />
  );
}
