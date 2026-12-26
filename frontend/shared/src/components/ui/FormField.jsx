import { useId } from "react";

const BASE_CONTROL_CLASSES =
  "w-full rounded-[10px] bg-[var(--bg-elevated)] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] text-base sm:text-[15px] leading-snug border transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-[var(--ease-out)] disabled:bg-[var(--bg-subtle)] disabled:text-[var(--text-disabled)] disabled:border-[var(--border-hairline)] disabled:cursor-not-allowed";

const READONLY_CLASSES =
  "read-only:bg-[var(--bg-subtle)]/65 read-only:text-[var(--text-secondary)] read-only:border-[var(--border-hairline)] read-only:cursor-default";

const NORMAL_BORDER =
  "border-[var(--border-control)] hover:border-[var(--border-control-hover)] focus:border-[var(--border-focus)] focus:outline-none focus:ring-3 focus:ring-[var(--brand-pine)]/18";

const ERROR_BORDER =
  "border-[var(--semantic-error-solid)] focus:border-[var(--semantic-error-solid)] focus:outline-none focus:ring-3 focus:ring-[var(--semantic-error-solid)]/20";

function FieldWrapper({ id, label, required, hint, error, children }) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={id}
          className="block text-[13px] font-medium text-[var(--text-primary)]"
        >
          {label}
          {required && (
            <span className="ml-1 text-[var(--accent-amber-ink)]" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      {children({ describedBy })}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-[var(--semantic-error-text)]">
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="text-xs text-[var(--text-muted)]">
          {hint}
        </p>
      )}
    </div>
  );
}

export function Input({
  id: providedId,
  label,
  required = false,
  hint,
  error,
  startAdornment = null,
  endAdornment = null,
  className = "",
  ref,
  ...props
}) {
  const generatedId = useId();
  const id = providedId || generatedId;
  const hasAdornment = Boolean(startAdornment || endAdornment);

  return (
    <FieldWrapper id={id} label={label} required={required} hint={hint} error={error}>
      {({ describedBy }) => {
        const inputEl = (
          <input
            ref={ref}
            id={id}
            required={required}
            aria-invalid={error ? "true" : undefined}
            aria-describedby={describedBy}
            className={[
              BASE_CONTROL_CLASSES,
              READONLY_CLASSES,
              "min-h-[42px] py-2",
              startAdornment ? "pl-9" : "pl-3.5",
              endAdornment ? "pr-14" : "pr-3.5",
              error ? ERROR_BORDER : NORMAL_BORDER,
              className,
            ]
              .filter(Boolean)
              .join(" ")}
            {...props}
          />
        );

        if (!hasAdornment) {
          return inputEl;
        }

        return (
          <div className="relative flex items-center">
            {startAdornment && (
              <span className="pointer-events-none absolute left-3 flex items-center text-[var(--text-tertiary)]">
                {startAdornment}
              </span>
            )}
            {inputEl}
            {endAdornment && (
              <span className="absolute right-2.5 flex items-center">
                {endAdornment}
              </span>
            )}
          </div>
        );
      }}
    </FieldWrapper>
  );
}

export function Textarea({
  id: providedId,
  label,
  required = false,
  hint,
  error,
  rows = 4,
  className = "",
  ref,
  ...props
}) {
  const generatedId = useId();
  const id = providedId || generatedId;

  return (
    <FieldWrapper id={id} label={label} required={required} hint={hint} error={error}>
      {({ describedBy }) => (
        <textarea
          ref={ref}
          id={id}
          rows={rows}
          required={required}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={describedBy}
          className={[
            BASE_CONTROL_CLASSES,
            READONLY_CLASSES,
            "px-3.5 py-2.5 resize-y",
            error ? ERROR_BORDER : NORMAL_BORDER,
            className,
          ]
            .filter(Boolean)
            .join(" ")}
          {...props}
        />
      )}
    </FieldWrapper>
  );
}

export function Select({
  id: providedId,
  label,
  required = false,
  hint,
  error,
  className = "",
  children,
  ref,
  ...props
}) {
  const generatedId = useId();
  const id = providedId || generatedId;

  return (
    <FieldWrapper id={id} label={label} required={required} hint={hint} error={error}>
      {({ describedBy }) => (
        <div className="relative">
          <select
            ref={ref}
            id={id}
            required={required}
            aria-invalid={error ? "true" : undefined}
            aria-describedby={describedBy}
            className={[
              BASE_CONTROL_CLASSES,
              "min-h-[42px] appearance-none pl-3.5 pr-9 py-2",
              error ? ERROR_BORDER : NORMAL_BORDER,
              className,
            ]
              .filter(Boolean)
              .join(" ")}
            {...props}
          >
            {children}
          </select>
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
          >
            <path
              fillRule="evenodd"
              d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z"
              clipRule="evenodd"
            />
          </svg>
        </div>
      )}
    </FieldWrapper>
  );
}
