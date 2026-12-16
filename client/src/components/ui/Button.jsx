const VARIANT_CLASSES = {
  amber:
    "bg-[var(--accent-amber-ink)] text-white border border-transparent hover:bg-[var(--accent-amber-hover)] shadow-[var(--shadow-xs)]",
  primary:
    "bg-[var(--text-primary)] text-white border border-transparent hover:bg-[#333835] shadow-[var(--shadow-xs)]",
  secondary:
    "bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] shadow-[var(--shadow-xs)]",
  ghost:
    "bg-transparent text-[var(--text-secondary)] border border-transparent hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
  danger:
    "bg-[var(--semantic-error-solid)] text-white border border-transparent hover:bg-[#8c2d2d] shadow-[var(--shadow-xs)]",
  dangerSoft:
    "bg-[var(--semantic-error-bg)] text-[var(--semantic-error-text)] border border-[var(--semantic-error-border)] hover:bg-[#f6dfdf]",
};

const SIZE_CLASSES = {
  sm: "min-h-9 px-3 text-[13px] rounded-[9px] gap-1.5",
  md: "min-h-10 px-4 text-[13px] rounded-[10px] gap-2",
  lg: "min-h-11 px-5 text-[14px] rounded-[11px] gap-2",
};

export default function Button({
  type = "button",
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  className = "",
  children,
  ref,
  ...props
}) {
  const isDisabled = disabled || loading;
  const variantCls = VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary;
  const sizeCls = SIZE_CLASSES[size] || SIZE_CLASSES.md;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={[
        "inline-flex items-center justify-center font-medium select-none cursor-pointer",
        "transition-[background-color,border-color,color,transform,opacity] duration-150 ease-[var(--ease-out)]",
        "active:scale-[0.98] disabled:opacity-55 disabled:cursor-not-allowed disabled:active:scale-100",
        variantCls,
        sizeCls,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="inline-block h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {children}
    </button>
  );
}
