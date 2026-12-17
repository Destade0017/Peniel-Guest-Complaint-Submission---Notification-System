export function Skeleton({ className = "h-4 w-full" }) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-lg bg-[var(--bg-skeleton)] animate-peniel-skeleton ${className}`}
    />
  );
}

export function TableSkeleton({ rows = 5, columns = 4 }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading records"
      className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] overflow-hidden"
    >
      <div className="px-5 py-3.5 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] grid gap-4" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {Array.from({ length: columns }).map((_, i) => (
          <Skeleton key={i} className="h-3 w-20" />
        ))}
      </div>
      <div className="divide-y divide-[var(--border-hairline)]">
        {Array.from({ length: rows }).map((_, rowIdx) => (
          <div
            key={rowIdx}
            className="px-5 py-4 grid gap-4 items-center"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: columns }).map((_, colIdx) => (
              <Skeleton key={colIdx} className={colIdx === 0 ? "h-4 w-28" : "h-4 w-full max-w-[180px]"} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({ title, description, action, icon }) {
  return (
    <div className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-6 py-12 text-center">
      {icon && (
        <div
          aria-hidden="true"
          className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
        >
          {icon}
        </div>
      )}
      <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">{title}</h3>
      {description && (
        <p className="mx-auto mt-1 max-w-md text-[14px] text-[var(--text-secondary)] leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

const TOAST_DOT = {
  success: "bg-[var(--semantic-success-solid)]",
  warning: "bg-[var(--semantic-warning-solid)]",
  error: "bg-[var(--semantic-error-solid)]",
  info: "bg-[var(--semantic-info-solid)]",
};

export function Toast({ message, tone = "success", onDismiss }) {
  if (!message) return null;

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      aria-live={tone === "error" ? "assertive" : "polite"}
      className="fixed top-4 right-4 z-50 max-w-sm rounded-xl glass-surface animate-peniel-toast px-4 py-3 flex items-center gap-3"
    >
      <span
        aria-hidden="true"
        className={`h-2 w-2 shrink-0 rounded-full ${TOAST_DOT[tone] || TOAST_DOT.info}`}
      />
      <p className="text-[13px] font-medium text-[var(--text-primary)] leading-snug">{message}</p>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="ml-auto rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors duration-150 cursor-pointer"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
            <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
          </svg>
        </button>
      )}
    </div>
  );
}
