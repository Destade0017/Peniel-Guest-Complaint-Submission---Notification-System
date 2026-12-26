const TONE_CLASSES = {
  success: {
    pill: "bg-[var(--semantic-success-bg)] text-[var(--semantic-success-text)] border-[var(--semantic-success-border)]",
    dot: "bg-[var(--semantic-success-solid)]",
  },
  warning: {
    pill: "bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning-text)] border-[var(--semantic-warning-border)]",
    dot: "bg-[var(--semantic-warning-solid)]",
  },
  error: {
    pill: "bg-[var(--semantic-error-bg)] text-[var(--semantic-error-text)] border-[var(--semantic-error-border)]",
    dot: "bg-[var(--semantic-error-solid)]",
  },
  info: {
    pill: "bg-[var(--semantic-info-bg)] text-[var(--semantic-info-text)] border-[var(--semantic-info-border)]",
    dot: "bg-[var(--semantic-info-solid)]",
  },
  pending: {
    pill: "bg-[var(--semantic-pending-bg)] text-[var(--semantic-pending-text)] border-[var(--semantic-pending-border)]",
    dot: "bg-[var(--semantic-pending-solid)]",
  },
  neutral: {
    pill: "bg-[var(--semantic-neutral-bg)] text-[var(--semantic-neutral-text)] border-[var(--semantic-neutral-border)]",
    dot: "bg-[var(--semantic-neutral-solid)]",
  },
  amber: {
    pill: "bg-[var(--brand-brass-tint)] text-[var(--brand-brass-ink)] border-[var(--brand-brass-border)]",
    dot: "bg-[var(--brand-brass)]",
  },
  sage: {
    pill: "bg-[var(--brand-pine-tint)] text-[var(--brand-pine)] border-[var(--brand-pine-border)]",
    dot: "bg-[var(--brand-pine)]",
  },
  pine: {
    pill: "bg-[var(--brand-pine-tint)] text-[var(--brand-pine)] border-[var(--brand-pine-border)]",
    dot: "bg-[var(--brand-pine)]",
  },
  internal: {
    pill: "bg-[var(--staff-internal-bg,#fffbeb)] text-[var(--staff-internal-text,#92400e)] border-[var(--staff-internal-border,#fde68a)]",
    dot: "bg-[var(--staff-internal-border-accent,#d97706)]",
  },
  external: {
    pill: "bg-[var(--staff-external-bg,#eff6ff)] text-[var(--staff-external-text,#1e40af)] border-[var(--staff-external-border,#bfdbfe)]",
    dot: "bg-[var(--staff-external-border-accent,#2563eb)]",
  },
};

export default function Badge({
  tone = "neutral",
  dot = true,
  className = "",
  children,
  ...props
}) {
  const styles = TONE_CLASSES[tone] || TONE_CLASSES.neutral;

  return (
    <span
      className={[
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium leading-5 whitespace-nowrap",
        styles.pill,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {dot && <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${styles.dot}`} />}
      {children}
    </span>
  );
}
