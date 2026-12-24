import { useEffect, useRef, useState } from "react";
import { Badge, BrandLogo, Drawer } from "@shared/index.js";
import { formatDepartmentLabel } from "../pages/StaffDashboardPage.jsx";

const ROLE_DISPLAY = Object.freeze({
  MANAGEMENT: { label: "Management", tone: "amber" },
  FRONT_DESK: { label: "Front Desk", tone: "pine" },
  DEPARTMENT: { label: "Department", tone: "info" },
});

const SECTION_TITLES = Object.freeze({
  complaints: "Complaints",
  feedback: "Feedback",
  accounts: "Staff Accounts",
  notifications: "Notifications",
  settings: "Settings",
  account: "Account Security",
});

function NavIcon({ kind }) {
  if (kind === "complaints") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className="h-4 w-4 shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" d="M4.75 4.75h10.5a1.5 1.5 0 0 1 1.5 1.5v7.5a1.5 1.5 0 0 1-1.5 1.5H8l-3.25 2.5v-2.5h0a1.5 1.5 0 0 1-1.5-1.5v-7.5a1.5 1.5 0 0 1 1.5-1.5Z" />
      </svg>
    );
  }
  if (kind === "feedback") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className="h-4 w-4 shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 3.25l1.95 3.95 4.35.63-3.15 3.07.74 4.35L10 13.2l-3.89 2.05.74-4.35-3.15-3.07 4.35-.63L10 3.25Z" />
      </svg>
    );
  }
  if (kind === "accounts") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className="h-4 w-4 shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 16.25v-1a3.25 3.25 0 0 0-3.25-3.25h-4a3.25 3.25 0 0 0-3.25 3.25v1M8.25 8.75a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm8.75 7.5v-1a3 3 0 0 0-2.25-2.9M12.75 3.9a2.5 2.5 0 0 1 0 4.7" />
      </svg>
    );
  }
  if (kind === "settings") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className="h-4 w-4 shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M16.17 12.06a1.35 1.35 0 0 0 .27 1.49l.05.05a1.64 1.64 0 0 1-2.32 2.32l-.05-.05a1.35 1.35 0 0 0-1.49-.27 1.35 1.35 0 0 0-.82 1.24v.14a1.64 1.64 0 1 1-3.28 0v-.07a1.35 1.35 0 0 0-.88-1.24 1.35 1.35 0 0 0-1.49.27l-.05.05a1.64 1.64 0 0 1-2.32-2.32l.05-.05a1.35 1.35 0 0 0 .27-1.49 1.35 1.35 0 0 0-1.24-.82H3.7a1.64 1.64 0 1 1 0-3.28h.07a1.35 1.35 0 0 0 1.24-.88 1.35 1.35 0 0 0-.27-1.49l-.05-.05a1.64 1.64 0 0 1 2.32-2.32l.05.05a1.35 1.35 0 0 0 1.49.27h.06a1.35 1.35 0 0 0 .82-1.24V3.7a1.64 1.64 0 1 1 3.28 0v.07a1.35 1.35 0 0 0 .82 1.24 1.35 1.35 0 0 0 1.49-.27l.05-.05a1.64 1.64 0 0 1 2.32 2.32l-.05.05a1.35 1.35 0 0 0-.27 1.49v.06a1.35 1.35 0 0 0 1.24.82h.14a1.64 1.64 0 1 1 0 3.28h-.07a1.35 1.35 0 0 0-1.24.82Z" />
      </svg>
    );
  }
  if (kind === "signout") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className="h-4 w-4 shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 16.5H5.25A1.75 1.75 0 0 1 3.5 14.75v-9.5A1.75 1.75 0 0 1 5.25 3.5H7.5M13 13.25 16.25 10 13 6.75M16.25 10H7.5" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className="h-4 w-4 shrink-0">
      <path strokeLinecap="round" strokeLinejoin="round" d="M10 3.25a4.5 4.5 0 0 0-4.5 4.5v2.45c0 .7-.26 1.38-.73 1.9l-.77.85h12l-.77-.85a2.85 2.85 0 0 1-.73-1.9V7.75a4.5 4.5 0 0 0-4.5-4.5Zm-1.75 12.25a1.75 1.75 0 0 0 3.5 0" />
    </svg>
  );
}

export function StaffPortalHeader({
  user,
  activeSection = "complaints",
  onNavigateComplaints,
  onNavigateFeedback,
  onNavigateAccounts,
  onNavigateNotifications,
  onNavigateSettings,
  onLogout,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuRef = useRef(null);
  const menuTriggerRef = useRef(null);
  const settingsItemRef = useRef(null);
  const signOutItemRef = useRef(null);
  const pendingMenuFocusIndexRef = useRef(null);

  const isManagement = user?.role === "MANAGEMENT";
  const departmentLabel =
    user?.role === "DEPARTMENT" && user?.departmentKey
      ? formatDepartmentLabel(user.departmentKey)
      : "";
  const isSettingsActive = activeSection === "settings";
  const roleMeta = ROLE_DISPLAY[user?.role] || {
    label: user?.role || "Staff",
    tone: "neutral",
  };
  const sectionTitle = SECTION_TITLES[activeSection] || "Operations";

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
    if (!menuOpen) return undefined;

    if (pendingMenuFocusIndexRef.current !== null) {
      const targetIndex = pendingMenuFocusIndexRef.current;
      pendingMenuFocusIndexRef.current = null;
      const items = [settingsItemRef.current, signOutItemRef.current].filter(Boolean);
      items[targetIndex]?.focus();
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuTriggerRef.current?.focus();
      } else if (event.key === "Tab") {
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

  function handleMenuTriggerKeyDown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (menuOpen) {
        settingsItemRef.current?.focus();
      } else {
        pendingMenuFocusIndexRef.current = 0;
        setMenuOpen(true);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (menuOpen) {
        signOutItemRef.current?.focus();
      } else {
        pendingMenuFocusIndexRef.current = 1;
        setMenuOpen(true);
      }
    }
  }

  function handleMenuKeyDown(event) {
    const items = [settingsItemRef.current, signOutItemRef.current].filter(Boolean);
    if (items.length === 0) return;

    const currentIndex = items.indexOf(document.activeElement);

    if (event.key === "ArrowDown") {
      event.preventDefault();
      const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % items.length;
      items[nextIndex]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const prevIndex =
        currentIndex === -1 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length;
      items[prevIndex]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  }

  function handleDrawerNavigate(callback) {
    setDrawerOpen(false);
    callback?.();
  }

  return (
    <>
      {/* Persistent Desktop Left Sidebar (>= 1024px, 240px wide) */}
      <aside
        aria-label="Staff workspace sidebar"
        className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-60 lg:flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-sidebar)]"
      >
        {/* Brand lockup on clean neutral surface */}
        <div className="flex h-16 shrink-0 items-center border-b border-[var(--border-hairline)] px-4">
          <button
            type="button"
            onClick={onNavigateComplaints}
            className="flex min-w-0 items-center gap-2.5 rounded-lg py-0.5 text-left cursor-pointer focus-visible:outline-2"
          >
            <BrandLogo size="sm" alt="Peniel Serviced Apartments" />
          </button>
        </div>

        {/* Role-aware primary navigation */}
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <p className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
            Workspace
          </p>
          <nav aria-label="Staff portal navigation" className="space-y-1">
            {navItems.map((item) => {
              const isActive = activeSection === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={item.onClick}
                  className={[
                    "group flex min-h-10 w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)] ease-[var(--ease-out)]",
                    isActive
                      ? "bg-[var(--bg-sidebar-selected)] font-semibold text-[var(--brand-pine)] ring-1 ring-[var(--brand-pine-border)]/80"
                      : "font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-sidebar-hover)] hover:text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  <NavIcon kind={item.key} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Pinned Sidebar Footer Account Menu */}
        <div ref={menuRef} className="relative shrink-0 border-t border-[var(--border-hairline)] p-3">
          <button
            ref={menuTriggerRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? "staff-account-menu" : undefined}
            onClick={() => setMenuOpen((prev) => !prev)}
            onKeyDown={handleMenuTriggerKeyDown}
            className="flex w-full items-center justify-between gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-left shadow-[var(--shadow-xs)] hover:bg-[var(--bg-subtle)]/70 focus-visible:outline-2 cursor-pointer transition-[background-color] duration-[var(--duration-fast)]"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                {user?.displayName || user?.email}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <Badge tone={roleMeta.tone} dot={false}>
                  {roleMeta.label}
                </Badge>
                {departmentLabel && (
                  <span className="truncate text-[11px] font-medium text-[var(--text-tertiary)]">
                    {departmentLabel}
                  </span>
                )}
              </div>
            </div>
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]"
            >
              <path
                fillRule="evenodd"
                d="M14.78 11.78a.75.75 0 0 1-1.06 0L10 8.06l-3.72 3.72a.75.75 0 1 1-1.06-1.06l4.25-4.25a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06Z"
                clipRule="evenodd"
              />
            </svg>
          </button>

          {menuOpen && (
            <div
              id="staff-account-menu"
              role="menu"
              aria-label="Account menu"
              onKeyDown={handleMenuKeyDown}
              className="absolute bottom-full left-3 right-3 mb-2 z-40 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-lg)] animate-peniel-fade py-1.5"
            >
              <div className="border-b border-[var(--border-hairline)] px-3.5 py-2.5">
                <p className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                  {user?.displayName}
                </p>
                <p className="truncate text-xs text-[var(--text-tertiary)]">{user?.email}</p>
                {departmentLabel && (
                  <p className="mt-0.5 truncate text-[11px] font-medium text-[var(--text-secondary)]">
                    Department: {departmentLabel}
                  </p>
                )}
              </div>

              <div className="py-1">
                <button
                  ref={settingsItemRef}
                  type="button"
                  role="menuitem"
                  aria-current={isSettingsActive ? "page" : undefined}
                  onClick={() => {
                    setMenuOpen(false);
                    onNavigateSettings?.();
                  }}
                  className={[
                    "flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] hover:bg-[var(--bg-subtle)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)]",
                    isSettingsActive
                      ? "bg-[var(--bg-sidebar-selected)] font-semibold text-[var(--brand-pine)]"
                      : "font-medium text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  <NavIcon kind="settings" />
                  <span>Settings</span>
                </button>
              </div>

              <div className="border-t border-[var(--border-hairline)] pt-1">
                <button
                  ref={signOutItemRef}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onLogout?.();
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] font-medium text-[var(--semantic-error-text)] hover:bg-[var(--semantic-error-bg)]/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)]"
                >
                  <NavIcon kind="signout" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Compact Top Utility Header (56px high) */}
      <header className="sticky top-0 z-20 h-14 border-b border-[var(--border-hairline)] bg-[var(--bg-staff-canvas)]/95 lg:pl-60">
        <div className="mx-auto flex h-full w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          {/* Mobile & Tablet (<1024px): Logo + Brand */}
          <div className="flex min-w-0 items-center gap-2.5 lg:hidden">
            <button
              type="button"
              onClick={onNavigateComplaints}
              className="flex min-w-0 items-center gap-2 rounded-lg py-0.5 text-left cursor-pointer"
            >
              <BrandLogo size="sm" alt="" />
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-[13px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                  Staff Portal
                </span>
                <span className="block truncate text-[11px] font-medium text-[var(--text-tertiary)]">
                  {sectionTitle}
                </span>
              </span>
            </button>
          </div>

          {/* Desktop (>=1024px): Contextual Workspace Title */}
          <div className="hidden lg:flex items-center gap-2.5 min-w-0">
            <span className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              {sectionTitle}
            </span>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              /
            </span>
            <span className="truncate text-xs text-[var(--text-tertiary)]">
              Peniel Staff Portal
            </span>
          </div>

          {/* Desktop (>=1024px): Subtle Role Context Badge */}
          <div className="hidden lg:flex items-center gap-2">
            <Badge tone={roleMeta.tone} dot={false}>
              {roleMeta.label}
            </Badge>
          </div>

          {/* Mobile & Tablet (<1024px): Accessible Drawer Trigger */}
          <div className="flex shrink-0 items-center lg:hidden">
            <button
              type="button"
              aria-label={drawerOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={drawerOpen}
              aria-controls="staff-mobile-menu"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[10px] border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-primary)] shadow-[var(--shadow-xs)] hover:border-[var(--border-control-hover)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-[background-color,border-color] duration-[var(--duration-fast)]"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.7}
                className="h-4 w-4"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />
              </svg>
              <span>Menu</span>
            </button>
          </div>
        </div>
      </header>

      {/* Responsive Modal Navigation Drawer (<1024px) reusing shared Drawer primitive */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Peniel Staff Portal"
        description="Operations & Guest Care"
        widthClass="max-w-xs"
      >
        <div id="staff-mobile-menu" className="flex h-full flex-col justify-between gap-6">
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/75 p-3">
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                  {user?.displayName || user?.email}
                </p>
                {user?.email && (
                  <p className="truncate text-xs text-[var(--text-tertiary)]">{user.email}</p>
                )}
                {departmentLabel && (
                  <p className="mt-0.5 truncate text-[11px] font-medium text-[var(--text-secondary)]">
                    Department: {departmentLabel}
                  </p>
                )}
              </div>
              <Badge tone={roleMeta.tone} dot={false}>
                {roleMeta.label}
              </Badge>
            </div>

            <div>
              <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
                Workspace
              </p>
              <nav aria-label="Mobile staff navigation" className="space-y-1">
                {navItems.map((item) => {
                  const isActive = activeSection === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => handleDrawerNavigate(item.onClick)}
                      className={[
                        "flex min-h-10 w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)]",
                        isActive
                          ? "bg-[var(--bg-sidebar-selected)] font-semibold text-[var(--brand-pine)] ring-1 ring-[var(--brand-pine-border)]/80"
                          : "font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
                      ].join(" ")}
                    >
                      <NavIcon kind={item.key} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
          </div>

          <div className="space-y-1 border-t border-[var(--border-hairline)] pt-4">
            <button
              type="button"
              aria-current={isSettingsActive ? "page" : undefined}
              onClick={() => handleDrawerNavigate(onNavigateSettings)}
              className={[
                "flex min-h-10 w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] focus-visible:outline-2 cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)]",
                isSettingsActive
                  ? "bg-[var(--bg-sidebar-selected)] font-semibold text-[var(--brand-pine)] ring-1 ring-[var(--brand-pine-border)]/80"
                  : "font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]",
              ].join(" ")}
            >
              <NavIcon kind="settings" />
              <span>Settings</span>
            </button>
            <button
              type="button"
              onClick={() => handleDrawerNavigate(onLogout)}
              className="flex min-h-10 w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] font-medium text-[var(--semantic-error-text)] hover:bg-[var(--semantic-error-bg)]/60 focus-visible:outline-2 cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)]"
            >
              <NavIcon kind="signout" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </Drawer>
    </>
  );
}
