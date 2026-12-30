const VARIANT_STYLES = Object.freeze({
  success: {
    borderClass: "border-l-[var(--semantic-success-solid)]",
    badgeClass:
      "bg-[var(--semantic-success-bg)] text-[var(--semantic-success-text)]",
  },
  error: {
    borderClass: "border-l-[var(--semantic-error-solid)]",
    badgeClass:
      "bg-[var(--semantic-error-bg)] text-[var(--semantic-error-text)]",
  },
  warning: {
    borderClass: "border-l-[var(--semantic-warning-solid)]",
    badgeClass:
      "bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning-text)]",
  },
  info: {
    borderClass: "border-l-[var(--semantic-info-solid)]",
    badgeClass: "bg-[var(--semantic-info-bg)] text-[var(--semantic-info-text)]",
  },
});

function ToastIcon({ variant }) {
  if (variant === "success") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        className="h-4 w-4"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="m5 10.5 3.25 3.25L15 7"
        />
      </svg>
    );
  }

  if (variant === "error") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.85}
        className="h-4 w-4"
      >
        <circle cx="10" cy="10" r="7.25" />
        <path strokeLinecap="round" d="M10 6.5v4.25m0 2.75h.01" />
      </svg>
    );
  }

  if (variant === "warning") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.85}
        className="h-4 w-4"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M8.71 3.74 2.48 14.5A1.5 1.5 0 0 0 3.77 16.75h12.46a1.5 1.5 0 0 0 1.29-2.25L11.29 3.74a1.5 1.5 0 0 0-2.58 0Z"
        />
        <path strokeLinecap="round" d="M10 7.75v3.5m0 2.5h.01" />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      className="h-4 w-4"
    >
      <circle cx="10" cy="10" r="7.25" />
      <path strokeLinecap="round" d="M10 9.25v4.25m0-7h.01" />
    </svg>
  );
}

export function ToastViewport({ toasts = [], onDismiss, onPause, onResume }) {
  return (
    <div
      role="region"
      aria-label="Status notifications"
      className="pointer-events-none fixed top-16 inset-x-3 z-[60] mx-auto flex max-w-[400px] flex-col gap-2.5 sm:inset-x-auto sm:right-4 sm:mx-0 sm:w-full sm:max-w-[380px]"
    >
      {toasts.map((toast) => {
        const style = VARIANT_STYLES[toast.variant] || VARIANT_STYLES.info;
        const isAssertive =
          toast.variant === "error" || toast.variant === "warning";

        return (
          <div
            key={toast.id}
            role={isAssertive ? "alert" : "status"}
            aria-live={isAssertive ? "assertive" : "polite"}
            aria-atomic="true"
            data-toast-variant={toast.variant}
            onMouseEnter={() => onPause?.(toast.id, "hover")}
            onMouseLeave={() => onResume?.(toast.id, "hover")}
            onFocus={() => onPause?.(toast.id, "focus")}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                onResume?.(toast.id, "focus");
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                onDismiss?.(toast.id);
              }
            }}
            className={`pointer-events-auto animate-peniel-toast flex items-start gap-3 rounded-[10px] border border-[var(--border-hairline)] border-l-[3px] bg-[var(--bg-elevated)] px-3.5 py-3 shadow-[var(--shadow-md)] ${style.borderClass}`}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${style.badgeClass}`}
            >
              <ToastIcon variant={toast.variant} />
            </span>

            <div className="min-w-0 flex-1">
              {toast.title && (
                <p className="text-[13px] font-semibold leading-snug text-[var(--text-primary)] break-words">
                  {toast.title}
                </p>
              )}
              <p
                className={
                  toast.title
                    ? "mt-0.5 text-[12.5px] leading-snug text-[var(--text-secondary)] break-words"
                    : "text-[13px] font-medium leading-snug text-[var(--text-primary)] break-words"
                }
              >
                {toast.message}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onDismiss?.(toast.id)}
              aria-label="Dismiss notification"
              className="-mr-1 -mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-tertiary)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-muted-surface)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--border-focus)] cursor-pointer"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-4 w-4"
              >
                <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
              </svg>
            </button>
          </div>
        );
      })}
    </div>
  );
}
