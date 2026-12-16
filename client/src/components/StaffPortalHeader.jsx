import { useEffect, useRef, useState } from "react";
import { Badge } from "./ui/index.js";

const ROLE_DISPLAY = Object.freeze({
  MANAGEMENT: { label: "Management", tone: "amber" },
  FRONT_DESK: { label: "Front Desk", tone: "sage" },
  DEPARTMENT: { label: "Department", tone: "info" },
});

export function StaffPortalHeader({
  user,
  activeSection = "complaints",
  onNavigateComplaints,
  onNavigateFeedback,
  onNavigateAccounts,
  onNavigateNotifications,
  onNavigateChangePassword,
  onNavigateGuestPortal,
  onLogout,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const isManagement = user?.role === "MANAGEMENT";
  const roleMeta = ROLE_DISPLAY[user?.role] || {
    label: user?.role || "Staff",
    tone: "neutral",
  };

  useEffect(() => {
    if (!menuOpen) return undefined;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    }

    function handlePointerDown(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-30 glass-nav">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onNavigateComplaints}
            className="flex items-center gap-2.5 text-left cursor-pointer rounded-lg py-1"
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--text-primary)] text-[13px] font-semibold tracking-tight text-[var(--bg-canvas)] shadow-[var(--shadow-xs)]"
            >
              P
            </span>
            <span className="leading-tight">
              <span className="block text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                Peniel Staff Portal
              </span>
              <span className="block text-[11px] font-medium text-[var(--text-muted)]">
                Operations &amp; Guest Care
              </span>
            </span>
          </button>
        </div>

        <nav
          aria-label="Staff portal navigation"
          className="flex flex-wrap items-center gap-1.5 sm:gap-2"
        >
          <button
            type="button"
            aria-current={activeSection === "complaints" ? "page" : undefined}
            onClick={onNavigateComplaints}
            className={[
              "min-h-9 rounded-[10px] px-3 py-1.5 text-[13px] font-medium cursor-pointer transition-[background-color,color] duration-150 ease-[var(--ease-out)]",
              activeSection === "complaints"
                ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-xs)] ring-1 ring-[var(--border-hairline)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            Complaints
          </button>

          <button
            type="button"
            aria-current={activeSection === "feedback" ? "page" : undefined}
            onClick={onNavigateFeedback}
            className={[
              "min-h-9 rounded-[10px] px-3 py-1.5 text-[13px] font-medium cursor-pointer transition-[background-color,color] duration-150 ease-[var(--ease-out)]",
              activeSection === "feedback"
                ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-xs)] ring-1 ring-[var(--border-hairline)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            Feedback
          </button>

          {isManagement && (
            <>
              <button
                type="button"
                aria-current={activeSection === "accounts" ? "page" : undefined}
                onClick={onNavigateAccounts}
                className={[
                  "min-h-9 rounded-[10px] px-3 py-1.5 text-[13px] font-medium cursor-pointer transition-[background-color,color] duration-150 ease-[var(--ease-out)]",
                  activeSection === "accounts"
                    ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-xs)] ring-1 ring-[var(--border-hairline)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                Accounts
              </button>

              <button
                type="button"
                aria-current={activeSection === "notifications" ? "page" : undefined}
                onClick={onNavigateNotifications}
                className={[
                  "min-h-9 rounded-[10px] px-3 py-1.5 text-[13px] font-medium cursor-pointer transition-[background-color,color] duration-150 ease-[var(--ease-out)]",
                  activeSection === "notifications"
                    ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-xs)] ring-1 ring-[var(--border-hairline)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                Notifications
              </button>
            </>
          )}
        </nav>

        <div ref={menuRef} className="relative flex items-center gap-2">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="inline-flex min-h-9 items-center gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-left text-[13px] shadow-[var(--shadow-xs)] hover:bg-[var(--bg-subtle)]/70 cursor-pointer transition-[background-color] duration-150"
          >
            <span className="max-w-[140px] truncate font-medium text-[var(--text-primary)]">
              {user?.displayName || user?.email}
            </span>
            <Badge tone={roleMeta.tone} dot={false}>
              {roleMeta.label}
            </Badge>
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="h-4 w-4 text-[var(--text-muted)]"
            >
              <path
                fillRule="evenodd"
                d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z"
                clipRule="evenodd"
              />
            </svg>
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Account menu"
              className="absolute right-0 top-full mt-2 w-60 rounded-xl glass-surface animate-peniel-fade py-1.5 z-40"
            >
              <div className="border-b border-[var(--border-hairline)] px-3.5 py-2.5">
                <p className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                  {user?.displayName}
                </p>
                <p className="truncate text-xs text-[var(--text-muted)]">{user?.email}</p>
              </div>

              <div className="py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onNavigateChangePassword?.();
                  }}
                  className="flex w-full items-center px-3.5 py-2 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  Change Password
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onNavigateGuestPortal?.();
                  }}
                  className="flex w-full items-center px-3.5 py-2 text-left text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Guest Portal
                </button>
              </div>

              <div className="border-t border-[var(--border-hairline)] pt-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onLogout?.();
                  }}
                  className="flex w-full items-center px-3.5 py-2 text-left text-[13px] font-medium text-[var(--semantic-error-text)] hover:bg-[var(--semantic-error-bg)]/60 cursor-pointer"
                >
                  Sign Out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
