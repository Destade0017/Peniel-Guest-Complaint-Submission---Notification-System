import { useEffect, useRef, useState } from "react";
import { Badge } from "@shared/components/ui/index.js";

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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const headerRef = useRef(null);
  const menuRef = useRef(null);
  const mobileToggleRef = useRef(null);
  const isManagement = user?.role === "MANAGEMENT";
  const roleMeta = ROLE_DISPLAY[user?.role] || {
    label: user?.role || "Staff",
    tone: "neutral",
  };

  const navItems = [
    { key: "complaints", label: "Complaints", onClick: onNavigateComplaints },
    { key: "feedback", label: "Feedback", onClick: onNavigateFeedback },
    ...(isManagement
      ? [
          { key: "accounts", label: "Accounts", onClick: onNavigateAccounts },
          { key: "notifications", label: "Notifications", onClick: onNavigateNotifications },
        ]
      : []),
  ];

  useEffect(() => {
    if (!menuOpen && !mobileMenuOpen) return undefined;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        if (menuOpen) setMenuOpen(false);
        if (mobileMenuOpen) {
          setMobileMenuOpen(false);
          mobileToggleRef.current?.focus();
        }
      }
    }

    function handlePointerDown(event) {
      if (menuOpen && menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
      if (mobileMenuOpen && headerRef.current && !headerRef.current.contains(event.target)) {
        setMobileMenuOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [menuOpen, mobileMenuOpen]);

  function handleMobileNavigate(callback) {
    setMobileMenuOpen(false);
    callback?.();
  }

  return (
    <header ref={headerRef} className="sticky top-0 z-30 glass-nav">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6 md:py-3">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => handleMobileNavigate(onNavigateComplaints)}
            className="flex min-w-0 items-center gap-2.5 text-left cursor-pointer rounded-lg py-0.5"
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--text-primary)] text-[13px] font-semibold tracking-tight text-[var(--bg-canvas)] shadow-[var(--shadow-xs)]"
            >
              P
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                Peniel Staff Portal
              </span>
              <span className="block truncate text-[11px] font-medium text-[var(--text-muted)]">
                Operations &amp; Guest Care
              </span>
            </span>
          </button>
        </div>

        {/* Desktop navigation (>= 768px) */}
        <nav
          aria-label="Staff portal navigation"
          className="hidden md:flex flex-wrap items-center gap-1.5 lg:gap-2"
        >
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-current={activeSection === item.key ? "page" : undefined}
              onClick={item.onClick}
              className={[
                "min-h-9 rounded-[10px] px-3 py-1.5 text-[13px] font-medium cursor-pointer transition-[background-color,color] duration-150 ease-[var(--ease-out)]",
                activeSection === item.key
                  ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-xs)] ring-1 ring-[var(--border-hairline)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Desktop account menu (>= 768px) */}
        <div ref={menuRef} className="relative hidden md:flex items-center gap-2">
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

        {/* Mobile menu toggle (< 768px) */}
        <div className="flex shrink-0 items-center md:hidden">
          <button
            ref={mobileToggleRef}
            type="button"
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileMenuOpen}
            aria-controls="staff-mobile-menu"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-primary)] shadow-[var(--shadow-xs)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-[background-color] duration-150"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.7}
              className="h-4 w-4"
            >
              {mobileMenuOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 5l10 10M15 5L5 15" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />
              )}
            </svg>
            <span>{mobileMenuOpen ? "Close" : "Menu"}</span>
          </button>
        </div>
      </div>

      {/* Collapsible mobile navigation panel (< 768px) */}
      {mobileMenuOpen && (
        <div
          id="staff-mobile-menu"
          className="border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)]/95 px-4 py-3 md:hidden animate-peniel-fade"
        >
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                {user?.displayName || user?.email}
              </p>
              {user?.email && (
                <p className="truncate text-xs text-[var(--text-muted)]">{user.email}</p>
              )}
            </div>
            <Badge tone={roleMeta.tone} dot={false}>
              {roleMeta.label}
            </Badge>
          </div>

          <nav aria-label="Mobile staff navigation" className="grid grid-cols-1 gap-1">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                aria-current={activeSection === item.key ? "page" : undefined}
                onClick={() => handleMobileNavigate(item.onClick)}
                className={[
                  "flex min-h-10 w-full items-center rounded-[10px] px-3 py-2 text-left text-[13px] font-medium cursor-pointer transition-[background-color,color] duration-150",
                  activeSection === item.key
                    ? "bg-[var(--bg-subtle)] text-[var(--text-primary)] ring-1 ring-[var(--border-hairline)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="mt-3 grid grid-cols-1 gap-1 border-t border-[var(--border-hairline)] pt-3">
            <button
              type="button"
              onClick={() => handleMobileNavigate(onNavigateChangePassword)}
              className="flex min-h-10 w-full items-center rounded-[10px] px-3 py-2 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              Change Password
            </button>
            <button
              type="button"
              onClick={() => handleMobileNavigate(onNavigateGuestPortal)}
              className="flex min-h-10 w-full items-center rounded-[10px] px-3 py-2 text-left text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Guest Portal
            </button>
            <button
              type="button"
              onClick={() => handleMobileNavigate(onLogout)}
              className="flex min-h-10 w-full items-center rounded-[10px] px-3 py-2 text-left text-[13px] font-medium text-[var(--semantic-error-text)] hover:bg-[var(--semantic-error-bg)]/60 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
