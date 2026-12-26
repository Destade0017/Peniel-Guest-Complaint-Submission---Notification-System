const TONE_MAP = {
  success:
    "bg-[var(--semantic-success-bg)] text-[var(--semantic-success-text)] border-[var(--semantic-success-border)]",
  warning:
    "bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning-text)] border-[var(--semantic-warning-border)]",
  error:
    "bg-[var(--semantic-error-bg)] text-[var(--semantic-error-text)] border-[var(--semantic-error-border)]",
  info:
    "bg-[var(--semantic-info-bg)] text-[var(--semantic-info-text)] border-[var(--semantic-info-border)]",
  neutral:
    "bg-[var(--semantic-neutral-bg)] text-[var(--semantic-neutral-text)] border-[var(--semantic-neutral-border)]",
  internal:
    "bg-[var(--staff-internal-bg,#fffbeb)] text-[var(--staff-internal-text,#92400e)] border-[var(--staff-internal-border,#fde68a)]",
  external:
    "bg-[var(--staff-external-bg,#eff6ff)] text-[var(--staff-external-text,#1e40af)] border-[var(--staff-external-border,#bfdbfe)]",
};

export default function Alert({
  tone = "info",
  title,
  action,
  className = "",
  children,
  ...props
}) {
  const isError = tone === "error";
  const toneCls = TONE_MAP[tone] || TONE_MAP.info;

  return (
    <div
      role={isError ? "alert" : "status"}
      className={[
        "rounded-xl border px-4 py-3 text-[14px] leading-relaxed flex items-start justify-between gap-3",
        toneCls,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold text-[13px] mb-0.5">{title}</p>}
        <div className="text-[13px] opacity-95">{children}</div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
