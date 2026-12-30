import { useEffect, useRef, useState } from "react";
import { Badge, Drawer } from "@shared/index.js";
import { StaffBrandMark } from "./StaffBrandMark.jsx";
import { formatDepartmentLabel } from "../pages/StaffDashboardPage.jsx";

const ROLE_DISPLAY = Object.freeze({
  MANAGEMENT: { label: "Management", tone: "amber" },
  FRONT_DESK: { label: "Front Desk", tone: "info" },
  DEPARTMENT: { label: "Department", tone: "neutral" },
});

const SECTION_TITLES = Object.freeze({
  dashboard: "Operations Overview",
  complaints: "Complaints",
  feedback: "Feedback",
  accounts: "Staff Accounts",
  notifications: "Notifications",
  settings: "Settings",
  account: "Account Security",
});

function getAccountInitials(user) {
  const source = (user?.displayName || user?.email || "ST").trim();
  const words = source.split(/[\s@._-]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function NavIcon({ kind, className = "h-4 w-4 shrink-0" }) {
  if (kind === "dashboard") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className={className}>
        <rect x="3" y="3" width="6" height="6" rx="1.25" />
        <rect x="11" y="3" width="6" height="6" rx="1.25" />
        <rect x="3" y="11" width="6" height="6" rx="1.25" />
        <rect x="11" y="11" width="6" height="6" rx="1.25" />
      </svg>
    );
  }
  if (kind === "complaints") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M5.5 3.25h6l3 3v10a1.25 1.25 0 0 1-1.25 1.25h-7.75a1.25 1.25 0 0 1-1.25-1.25V4.5A1.25 1.25 0 0 1 5.5 3.25Z" />
        <path strokeLinecap="round" d="M7 9.25h6M7 12.25h4.5" />
      </svg>
    );
  }
  if (kind === "feedback") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 3.25l1.95 3.95 4.35.63-3.15 3.07.74 4.35L10 13.2l-3.89 2.05.74-4.35-3.15-3.07 4.35-.63L10 3.25Z" />
      </svg>
    );
  }
  if (kind === "notifications") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 3.25a4.5 4.5 0 0 0-4.5 4.5v2.45c0 .7-.26 1.38-.73 1.9l-.77.85h12l-.77-.85a2.85 2.85 0 0 1-.73-1.9V7.75a4.5 4.5 0 0 0-4.5-4.5Zm-1.75 12.25a1.75 1.75 0 0 0 3.5 0" />
      </svg>
    );
  }
  if (kind === "accounts") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 16.25v-1a3.25 3.25 0 0 0-3.25-3.25h-4a3.25 3.25 0 0 0-3.25 3.25v1M8.25 8.75a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm8.75 7.5v-1a3 3 0 0 0-2.25-2.9M12.75 3.9a2.5 2.5 0 0 1 0 4.7" />
      </svg>
    );
  }
  if (kind === "settings") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M16.17 12.06a1.35 1.35 0 0 0 .27 1.49l.05.05a1.64 1.64 0 0 1-2.32 2.32l-.05-.05a1.35 1.35 0 0 0-1.49-.27 1.35 1.35 0 0 0-.82 1.24v.14a1.64 1.64 0 1 1-3.28 0v-.07a1.35 1.35 0 0 0-.88-1.24 1.35 1.35 0 0 0-1.49.27l-.05.05a1.64 1.64 0 0 1-2.32-2.32l.05-.05a1.35 1.35 0 0 0 .27-1.49 1.35 1.35 0 0 0-1.24-.82H3.7a1.64 1.64 0 1 1 0-3.28h.07a1.35 1.35 0 0 0 1.24-.88 1.35 1.35 0 0 0-.27-1.49l-.05-.05a1.64 1.64 0 0 1 2.32-2.32l.05.05a1.35 1.35 0 0 0 1.49.27h.06a1.35 1.35 0 0 0 .82-1.24V3.7a1.64 1.64 0 1 1 3.28 0v.07a1.35 1.35 0 0 0 .82 1.24 1.35 1.35 0 0 0 1.49-.27l.05-.05a1.64 1.64 0 0 1 2.32 2.32l-.05.05a1.35 1.35 0 0 0-.27 1.49v.06a1.35 1.35 0 0 0 1.24.82h.14a1.64 1.64 0 1 1 0 3.28h-.07a1.35 1.35 0 0 0-1.24.82Z" />
      </svg>
    );
  }
  if (kind === "signout") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 16.5H5.25A1.75 1.75 0 0 1 3.5 14.75v-9.5A1.75 1.75 0 0 1 5.25 3.5H7.5M13 13.25 16.25 10 13 6.75M16.25 10H7.5" />
      </svg>
    );
  }
  if (kind === "more") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className={className}>
        <circle cx="4.5" cy="10" r="1.4" />
        <circle cx="10" cy="10" r="1.4" />
        <circle cx="15.5" cy="10" r="1.4" />
      </svg>
    );
  }
  // Home icon (mobile bottom nav)
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 9.25 10 3.75l6.5 5.5v6.5a1 1 0 0 1-1 1h-3.5v-4.5h-4v4.5H4.5a1 1 0 0 1-1-1v-6.5Z" />
    </svg>
  );
}

export function StaffPortalHeader({
  user,
  activeSection = "complaints",
  shellVariant = "sidebar",
  contentMaxWidthClass = "max-w-6xl",
  onNavigateDashboard,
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
  const initials = getAccountInitials(user);

  const isCompactRail = shellVariant === "rail-light" || shellVariant === "rail-dark";
  const isDarkRail = shellVariant === "rail-dark";

  const handleDashboardNav = onNavigateDashboard || onNavigateComplaints;

  const operationsItems = [
    { key: "dashboard", label: "Dashboard", active: activeSection === "dashboard", onClick: handleDashboardNav },
    { key: "complaints", label: "Complaints", active: activeSection === "complaints", onClick: onNavigateComplaints },
    { key: "feedback", label: "Feedback", active: activeSection === "feedback", onClick: onNavigateFeedback },
    ...(isManagement
      ? [{ key: "notifications", label: "Notifications", active: activeSection === "notifications", onClick: onNavigateNotifications }]
      : []),
  ];

  const adminItems = [
    ...(isManagement
      ? [{ key: "accounts", label: "Accounts", active: activeSection === "accounts", onClick: onNavigateAccounts }]
      : []),
    { key: "settings", label: "Settings", active: isSettingsActive, onClick: onNavigateSettings },
  ];

  const bottomNavItems = [
    { key: "home", icon: "home", label: "Home", active: activeSection === "dashboard", onClick: handleDashboardNav },
    { key: "cases", icon: "complaints", label: "Cases", active: activeSection === "complaints", onClick: onNavigateComplaints },
    { key: "feedback", icon: "feedback", label: "Feedback", active: activeSection === "feedback", onClick: onNavigateFeedback },
    ...(isManagement
      ? [{ key: "alerts", icon: "notifications", label: "Alerts", active: activeSection === "notifications", onClick: onNavigateNotifications }]
      : []),
    { key: "more", icon: "more", label: "More", active: drawerOpen || isSettingsActive || activeSection === "accounts", onClick: () => setDrawerOpen(true) },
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

  function renderAccountMenu(positionClasses) {
    if (!menuOpen) return null;
    return (
      <div
        id="staff-account-menu"
        role="menu"
        aria-label="Account menu"
        onKeyDown={handleMenuKeyDown}
        className={`absolute z-40 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] py-1.5 text-[var(--text-primary)] shadow-[var(--shadow-lg)] animate-peniel-fade ${positionClasses}`}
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
              "flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] hover:bg-[var(--bg-muted-surface)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)]",
              isSettingsActive
                ? "bg-[var(--bg-sidebar-selected)] font-semibold text-[var(--staff-navy)]"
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
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] font-medium text-[var(--semantic-error-text)] hover:bg-[var(--semantic-error-bg)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)]"
          >
            <NavIcon kind="signout" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Persistent Desktop Sidebar (D2/D3 full 220px, D4 light 56px rail, D5 dark navy 56px rail) */}
      <aside
        aria-label="Staff workspace sidebar"
        data-shell-variant={shellVariant}
        className={[
          "hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:flex-col border-r",
          isCompactRail ? "lg:w-14" : "lg:w-[220px]",
          isDarkRail
            ? "border-white/10 bg-[var(--staff-navy)] text-white"
            : "border-[var(--border-hairline)] bg-[var(--bg-sidebar)] text-[var(--text-primary)]",
        ].join(" ")}
      >
        {/* Brand Header */}
        <div
          className={[
            "flex h-14 shrink-0 items-center border-b",
            isCompactRail ? "justify-center px-1.5" : "px-4",
            isDarkRail ? "border-white/10" : "border-[var(--border-hairline)]",
          ].join(" ")}
        >
          <button
            type="button"
            onClick={handleDashboardNav}
            aria-label={isCompactRail ? "Peniel Staff Portal Home" : undefined}
            className="flex min-w-0 items-center gap-2.5 rounded-[8px] py-0.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <StaffBrandMark
              size={isCompactRail ? "compact" : "sm"}
              darkRail={isDarkRail}
              alt="Peniel Apartments"
            />
            {!isCompactRail && (
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                  Peniel
                </span>
                <span className="block truncate text-[11px] font-medium text-[var(--text-tertiary)]">
                  Staff Portal
                </span>
              </span>
            )}
          </button>
        </div>

        {/* Role-Aware Navigation */}
        {isCompactRail ? (
          <div className="flex flex-1 flex-col items-center overflow-y-auto py-3">
            <nav
              aria-label="Staff portal navigation"
              className="flex w-full flex-col items-center gap-1.5 px-2"
            >
              {operationsItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  title={item.label}
                  aria-label={item.label}
                  aria-current={item.active ? "page" : undefined}
                  onClick={item.onClick}
                  className={[
                    "relative flex h-9 w-9 items-center justify-center rounded-[8px] cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)]",
                    isDarkRail
                      ? item.active
                        ? "bg-white/15 text-white"
                        : "text-white/70 hover:bg-white/10 hover:text-white"
                      : item.active
                        ? "bg-[var(--bg-elevated)] text-[var(--staff-navy)] shadow-[var(--shadow-xs)] ring-1 ring-[var(--border-hairline)] before:absolute before:-left-2 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-r-full before:bg-[var(--staff-navy)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-sidebar-hover)] hover:text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  <NavIcon kind={item.key} className="h-[18px] w-[18px] shrink-0" />
                </button>
              ))}

              <span
                aria-hidden="true"
                className={`my-1.5 h-px w-6 ${isDarkRail ? "bg-white/15" : "bg-[var(--border-hairline)]"}`}
              />

              {adminItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  title={item.label}
                  aria-label={item.label}
                  aria-current={item.active ? "page" : undefined}
                  onClick={item.onClick}
                  className={[
                    "relative flex h-9 w-9 items-center justify-center rounded-[8px] cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)]",
                    isDarkRail
                      ? item.active
                        ? "bg-white/15 text-white"
                        : "text-white/70 hover:bg-white/10 hover:text-white"
                      : item.active
                        ? "bg-[var(--bg-elevated)] text-[var(--staff-navy)] shadow-[var(--shadow-xs)] ring-1 ring-[var(--border-hairline)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-sidebar-hover)] hover:text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  <NavIcon kind={item.key} className="h-[18px] w-[18px] shrink-0" />
                </button>
              ))}
            </nav>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-3 py-4">
            <nav aria-label="Staff portal navigation" className="space-y-6">
              <div>
                <p className="mb-2 px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
                  Operations
                </p>
                <div className="space-y-0.5">
                  {operationsItems.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      aria-current={item.active ? "page" : undefined}
                      onClick={item.onClick}
                      className={[
                        "flex min-h-9 w-full items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-[13px] cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)]",
                        item.active
                          ? "bg-[var(--bg-sidebar-selected)] font-semibold text-[var(--staff-navy)]"
                          : "font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-sidebar-hover)] hover:text-[var(--text-primary)]",
                      ].join(" ")}
                    >
                      <NavIcon kind={item.key} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-2 px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
                  Administration
                </p>
                <div className="space-y-0.5">
                  {adminItems.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      aria-current={item.active ? "page" : undefined}
                      onClick={item.onClick}
                      className={[
                        "flex min-h-9 w-full items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-[13px] cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)]",
                        item.active
                          ? "bg-[var(--bg-sidebar-selected)] font-semibold text-[var(--staff-navy)]"
                          : "font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-sidebar-hover)] hover:text-[var(--text-primary)]",
                      ].join(" ")}
                    >
                      <NavIcon kind={item.key} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </nav>
          </div>
        )}

        {/* Pinned Sidebar Footer Account Trigger */}
        <div
          ref={menuRef}
          className={[
            "relative shrink-0 border-t",
            isCompactRail ? "flex justify-center p-2" : "p-3",
            isDarkRail ? "border-white/10" : "border-[var(--border-hairline)]",
          ].join(" ")}
        >
          {isCompactRail ? (
            <>
              <button
                ref={menuTriggerRef}
                type="button"
                aria-label={`${user?.displayName || user?.email} account menu`}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-controls={menuOpen ? "staff-account-menu" : undefined}
                title={user?.displayName || user?.email}
                onClick={() => setMenuOpen((prev) => !prev)}
                onKeyDown={handleMenuTriggerKeyDown}
                className={[
                  "flex h-9 w-9 items-center justify-center rounded-full text-[11px] font-semibold cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 transition-colors duration-[var(--duration-fast)]",
                  isDarkRail
                    ? "bg-white/15 text-white hover:bg-white/25"
                    : "border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--staff-navy)] hover:bg-[var(--bg-muted-surface)]",
                ].join(" ")}
              >
                {initials}
              </button>
              {renderAccountMenu("bottom-2 left-full ml-2 w-56")}
            </>
          ) : (
            <>
              <button
                ref={menuTriggerRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-controls={menuOpen ? "staff-account-menu" : undefined}
                onClick={() => setMenuOpen((prev) => !prev)}
                onKeyDown={handleMenuTriggerKeyDown}
                className="flex w-full items-center gap-2.5 rounded-[8px] px-2 py-2 text-left hover:bg-[var(--bg-sidebar-hover)] focus-visible:outline-2 cursor-pointer transition-[background-color] duration-[var(--duration-fast)]"
              >
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--staff-navy)] text-[11px] font-semibold text-white"
                >
                  {initials}
                </span>
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                    {user?.displayName || user?.email}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <span className="truncate text-[11px] font-medium text-[var(--text-tertiary)]">
                      {roleMeta.label}
                    </span>
                    {departmentLabel && (
                      <>
                        <span aria-hidden="true" className="text-[11px] text-[var(--text-tertiary)]">
                          &middot;
                        </span>
                        <span className="truncate text-[11px] text-[var(--text-tertiary)]">
                          {departmentLabel}
                        </span>
                      </>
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
              {renderAccountMenu("bottom-full left-3 right-3 mb-2")}
            </>
          )}
        </div>
      </aside>

      {/* Top Utility Header (Desktop contextual bar + Tablet/Mobile D6 bar) */}
      <header
        className={[
          "sticky top-0 z-20 h-14 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]",
          isCompactRail ? "lg:pl-14" : "lg:pl-[220px]",
        ].join(" ")}
      >
        <div className={`mx-auto flex h-full w-full ${contentMaxWidthClass} items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6 lg:px-8`}>
          {/* Mobile & Tablet (<1024px): Accessible Drawer Trigger + Brand */}
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5 lg:hidden">
            <button
              type="button"
              aria-label={drawerOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={drawerOpen}
              aria-controls="staff-mobile-menu"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-muted-surface)] cursor-pointer transition-[background-color,border-color] duration-[var(--duration-fast)]"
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
            </button>
            <button
              type="button"
              onClick={handleDashboardNav}
              className="flex min-w-0 flex-1 items-center gap-2 rounded-[8px] py-0.5 text-left cursor-pointer"
            >
              <StaffBrandMark size="header" alt="" />
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-[13px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                  {sectionTitle}
                </span>
                <span className="block truncate text-[11px] font-medium text-[var(--text-tertiary)]">
                  Peniel Staff Portal
                </span>
              </span>
            </button>
          </div>

          {/* Mobile & Tablet (<1024px): Subtle Role Badge (omitted below 380px so title never truncates) */}
          <div className="hidden min-[380px]:flex shrink-0 items-center lg:hidden">
            <Badge tone={roleMeta.tone} dot={false}>
              {roleMeta.label}
            </Badge>
          </div>

          {/* Desktop (>=1024px): Contextual Breadcrumb */}
          <div className="hidden lg:flex items-center gap-2.5 min-w-0">
            <span className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              {sectionTitle}
            </span>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              /
            </span>
            <span className="truncate text-[12px] text-[var(--text-tertiary)]">
              Peniel Staff Portal
            </span>
          </div>

          {/* Desktop (>=1024px): Role Context Pill */}
          <div className="hidden lg:flex items-center gap-2">
            <Badge tone={roleMeta.tone} dot={false}>
              {roleMeta.label}
            </Badge>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar (<640px, D7) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] pb-[env(safe-area-inset-bottom)] sm:hidden"
      >
        <div
          className={`grid h-16 ${isManagement ? "grid-cols-5" : "grid-cols-4"}`}
        >
          {bottomNavItems.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-current={item.active ? "page" : undefined}
              onClick={item.onClick}
              className={[
                "flex min-h-11 flex-col items-center justify-center gap-1 px-1 text-[11px] leading-none cursor-pointer transition-colors duration-[var(--duration-fast)]",
                item.active
                  ? "font-semibold text-[var(--staff-navy)]"
                  : "font-medium text-[var(--text-tertiary)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              <NavIcon kind={item.icon} className="h-[18px] w-[18px] shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>
      </nav>

      {/* Responsive Slide-Over Navigation Drawer (<1024px, D6) */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Peniel Staff Portal"
        description="Operations & Guest Care"
        widthClass="max-w-xs"
      >
        <div id="staff-mobile-menu" className="flex h-full flex-col justify-between gap-6">
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3">
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--staff-navy)] text-[11px] font-semibold text-white"
              >
                {initials}
              </span>
              <div className="min-w-0 flex-1">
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

            <nav aria-label="Mobile staff navigation" className="space-y-5">
              <div>
                <p className="mb-2 px-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
                  Operations
                </p>
                <div className="space-y-0.5">
                  {operationsItems.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      aria-current={item.active ? "page" : undefined}
                      onClick={() => handleDrawerNavigate(item.onClick)}
                      className={[
                        "flex min-h-11 w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)]",
                        item.active
                          ? "bg-[var(--bg-sidebar-selected)] font-semibold text-[var(--staff-navy)]"
                          : "font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted-surface)] hover:text-[var(--text-primary)]",
                      ].join(" ")}
                    >
                      <NavIcon kind={item.key} />
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {isManagement && (
                <div>
                  <p className="mb-2 px-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
                    Administration
                  </p>
                  <div className="space-y-0.5">
                    <button
                      type="button"
                      aria-current={activeSection === "accounts" ? "page" : undefined}
                      onClick={() => handleDrawerNavigate(onNavigateAccounts)}
                      className={[
                        "flex min-h-11 w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)]",
                        activeSection === "accounts"
                          ? "bg-[var(--bg-sidebar-selected)] font-semibold text-[var(--staff-navy)]"
                          : "font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted-surface)] hover:text-[var(--text-primary)]",
                      ].join(" ")}
                    >
                      <NavIcon kind="accounts" />
                      <span>Accounts</span>
                    </button>
                  </div>
                </div>
              )}
            </nav>
          </div>

          <div className="space-y-1 border-t border-[var(--border-hairline)] pt-4">
            <button
              type="button"
              aria-current={isSettingsActive ? "page" : undefined}
              onClick={() => handleDrawerNavigate(onNavigateSettings)}
              className={[
                "flex min-h-11 w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] focus-visible:outline-2 cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)]",
                isSettingsActive
                  ? "bg-[var(--bg-sidebar-selected)] font-semibold text-[var(--staff-navy)]"
                  : "font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted-surface)]",
              ].join(" ")}
            >
              <NavIcon kind="settings" />
              <span>Settings</span>
            </button>
            <button
              type="button"
              onClick={() => handleDrawerNavigate(onLogout)}
              className="flex min-h-11 w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] font-medium text-[var(--semantic-error-text)] hover:bg-[var(--semantic-error-bg)] focus-visible:outline-2 cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)]"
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
