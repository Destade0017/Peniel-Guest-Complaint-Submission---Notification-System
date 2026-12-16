export function Card({ className = "", children, ...props }) {
  return (
    <div
      className={[
        "rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] shadow-[var(--shadow-xs)]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ className = "", children, ...props }) {
  return (
    <div className={["px-5 pt-5 pb-4 sm:px-6 sm:pt-6", className].filter(Boolean).join(" ")} {...props}>
      {children}
    </div>
  );
}

export function CardTitle({ as: Tag = "h2", className = "", children, ...props }) {
  return (
    <Tag
      className={[
        "text-[18px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] leading-snug",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </Tag>
  );
}

export function CardDescription({ className = "", children, ...props }) {
  return (
    <p
      className={["mt-1 text-[14px] text-[var(--text-secondary)] leading-relaxed", className]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </p>
  );
}

export function CardContent({ className = "", children, ...props }) {
  return (
    <div className={["px-5 pb-5 sm:px-6 sm:pb-6", className].filter(Boolean).join(" ")} {...props}>
      {children}
    </div>
  );
}

export function CardFooter({ className = "", children, ...props }) {
  return (
    <div
      className={[
        "px-5 py-3.5 sm:px-6 rounded-b-2xl bg-[var(--bg-subtle)]/70 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-end gap-2.5",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </div>
  );
}
