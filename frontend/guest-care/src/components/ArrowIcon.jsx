export function ArrowIcon({ className = "" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      className={[
        "guest-care-arrow h-4 w-4 shrink-0 transition-transform duration-[var(--duration-fast)] ease-[var(--ease-out)] group-hover:translate-x-[3px]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 8h10m0 0-3.5-3.5M13 8l-3.5 3.5" />
    </svg>
  );
}
