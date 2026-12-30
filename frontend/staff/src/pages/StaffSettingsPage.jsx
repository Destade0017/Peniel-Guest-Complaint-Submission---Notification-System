import { useEffect, useRef } from "react";
import { ChangePasswordForm } from "../components/account/ChangePasswordForm.jsx";
import { useToast } from "../components/toast/index.js";
import { formatDepartmentLabel } from "./StaffDashboardPage.jsx";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@shared/components/ui/index.js";

const ROLE_DISPLAY = Object.freeze({
  MANAGEMENT: { label: "Management", tone: "amber" },
  FRONT_DESK: { label: "Front Desk", tone: "pine" },
  DEPARTMENT: { label: "Department", tone: "info" },
});

function SettingsIcon({ kind, className = "h-4 w-4 shrink-0" }) {
  if (kind === "account") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 10a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5Zm-6 6.25v-.75a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v.75" />
      </svg>
    );
  }
  if (kind === "security") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 2.75 4.25 5v4.3c0 3.72 2.45 6.99 5.75 7.95 3.3-.96 5.75-4.23 5.75-7.95V5L10 2.75Z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 8.5v2.75m0 0h.01" />
      </svg>
    );
  }
  if (kind === "session") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3.25 5.25A1.5 1.5 0 0 1 4.75 3.75h10.5a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H4.75a1.5 1.5 0 0 1-1.5-1.5v-7ZM7.25 16.25h5.5M10 13.75v2.5" />
      </svg>
    );
  }
  if (kind === "admin") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 5.25h5.5v4.5h-5.5v-4.5Zm7 0h5.5v4.5h-5.5v-4.5Zm-7 6h5.5v3.5h-5.5v-3.5Zm7 0h5.5v3.5h-5.5v-3.5Z" />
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
  if (kind === "notifications") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 3.25a4.5 4.5 0 0 0-4.5 4.5v2.45c0 .7-.26 1.38-.73 1.9l-.77.85h12l-.77-.85a2.85 2.85 0 0 1-.73-1.9V7.75a4.5 4.5 0 0 0-4.5-4.5Zm-1.75 12.25a1.75 1.75 0 0 0 3.5 0" />
      </svg>
    );
  }
  if (kind === "info") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 17.25a7.25 7.25 0 1 0 0-14.5 7.25 7.25 0 0 0 0 14.5Zm0-7.5v3.5m0-6.25h.01" />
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
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.7} className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m7.75 5.25 4.75 4.75-4.75 4.75" />
    </svg>
  );
}

function SectionHeader({ id, icon, title, description }) {
  return (
    <CardHeader className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] max-sm:px-4! max-sm:pt-4! max-sm:pb-3.5! sm:px-6 sm:pt-6 sm:pb-4">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/75 text-[var(--brand-pine)]">
          <SettingsIcon kind={icon} />
        </span>
        <div className="min-w-0">
          <CardTitle
            id={id}
            className="max-sm:text-[15px]! leading-snug font-semibold tracking-[-0.015em]"
          >
            {title}
          </CardTitle>
          <CardDescription className="mt-0.5 max-sm:text-[12.5px]! leading-snug">
            {description}
          </CardDescription>
        </div>
      </div>
    </CardHeader>
  );
}

function renderWrappableEmail(email) {
  if (!email) return "—";
  const atIndex = email.indexOf("@");
  if (atIndex === -1) return email;
  return (
    <>
      {email.slice(0, atIndex + 1)}
      <wbr />
      {email.slice(atIndex + 1)}
    </>
  );
}

export function StaffSettingsPage({
  user,
  onSubmitPasswordChange,
  onLogout,
  onNavigateAccounts,
  onNavigateNotifications,
}) {
  const toast = useToast();
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const roleMeta = ROLE_DISPLAY[user?.role] || {
    label: user?.role || "Staff",
    tone: "neutral",
  };
  const isManagement = user?.role === "MANAGEMENT";
  const isDepartment = user?.role === "DEPARTMENT";
  const showManagedAccountNotice =
    user?.role === "FRONT_DESK" || user?.role === "DEPARTMENT";

  const assignedDepartmentLabel = isDepartment
    ? user?.departmentKey
      ? formatDepartmentLabel(user.departmentKey)
      : "—"
    : null;

  async function handlePasswordSubmit(payload) {
    const result = await onSubmitPasswordChange?.(payload);
    if (isMountedRef.current && result?.ok) {
      toast.success(
        "Password updated successfully. All other active sessions using this shared account have been signed out."
      );
    }
    return result;
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 sm:space-y-6">
      <header className="space-y-1 pb-0.5 sm:space-y-1.5 sm:pb-1">
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--text-tertiary)] sm:text-[11px]">
          Account &amp; Workspace
        </p>
        <h1
          id="staff-settings-heading"
          className="text-[20px] font-semibold leading-tight tracking-[-0.025em] text-[var(--text-primary)] sm:text-[28px]"
        >
          Settings
        </h1>
        <p className="max-w-2xl text-[13px] leading-snug text-[var(--text-secondary)] sm:text-[14px] sm:leading-relaxed">
          Manage your shared staff account details, password security, and current browser
          session.
        </p>
      </header>

      {/* Section A — Shared Account Overview */}
      <section aria-labelledby="settings-account-heading">
        <Card className="overflow-hidden">
          <SectionHeader
            id="settings-account-heading"
            icon="account"
            title="Shared Account Overview"
            description="Read-only details for the shared account currently signed in."
          />

          <CardContent className="space-y-4 max-sm:px-4! max-sm:pt-4! max-sm:pb-4! sm:px-6 sm:pt-5 sm:pb-6">
            <dl className="grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-2">
              <div className="min-w-0 rounded-xl border border-[var(--border-hairline)]/85 bg-[var(--bg-subtle)]/35 px-3.5 py-3">
                <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                  Account Name
                </dt>
                <dd className="mt-1 font-medium text-[var(--text-primary)] break-words">
                  {user?.displayName || "—"}
                </dd>
              </div>

              <div className="min-w-0 rounded-xl border border-[var(--border-hairline)]/85 bg-[var(--bg-subtle)]/35 px-3.5 py-3">
                <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                  Role
                </dt>
                <dd className="mt-1.5">
                  <Badge tone={roleMeta.tone} dot={false}>
                    {roleMeta.label}
                  </Badge>
                </dd>
              </div>

              <div
                className={`min-w-0 rounded-xl border border-[var(--border-hairline)]/85 bg-[var(--bg-subtle)]/35 px-3.5 py-3 ${
                  isDepartment ? "sm:col-span-2" : ""
                }`}
              >
                <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                  Sign-In Email
                </dt>
                <dd className="mt-1 font-medium text-[var(--text-primary)] break-words">
                  {renderWrappableEmail(user?.email)}
                </dd>
              </div>

              {isDepartment && (
                <div className="min-w-0 rounded-xl border border-[var(--border-hairline)]/85 bg-[var(--bg-subtle)]/35 px-3.5 py-3">
                  <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                    Assigned Department
                  </dt>
                  <dd className="mt-1 font-medium text-[var(--text-primary)] break-words">
                    {assignedDepartmentLabel}
                  </dd>
                </div>
              )}

              <div className="min-w-0 rounded-xl border border-[var(--border-hairline)]/85 bg-[var(--bg-subtle)]/35 px-3.5 py-3">
                <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                  Account Type
                </dt>
                <dd className="mt-1 font-medium text-[var(--text-primary)]">
                  Shared Staff Account
                </dd>
              </div>
            </dl>

            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 px-3.5 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              <SettingsIcon kind="info" className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-pine)]" />
              <div className="min-w-0 space-y-1">
                <p>
                  This is a shared operational account. Portal actions and audit records are
                  attributed to this shared account and role, never to an individual employee.
                </p>
                {showManagedAccountNotice && (
                  <p>
                    Contact Management if account details need updating or account access needs
                    to be reset.
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Section B — Password & Security */}
      <section aria-labelledby="settings-security-heading">
        <Card className="overflow-hidden">
          <SectionHeader
            id="settings-security-heading"
            icon="security"
            title="Password & Security"
            description="Update the password for this shared staff account."
          />

          <CardContent className="space-y-4 max-sm:px-4! max-sm:pt-4! max-sm:pb-4! sm:space-y-5 sm:px-6 sm:pt-5 sm:pb-6">
            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 px-3.5 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              <SettingsIcon kind="security" className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-pine)]" />
              <p className="min-w-0">
                Changing this password immediately signs out all other active browsers and
                devices using this shared account.
              </p>
            </div>

            <ChangePasswordForm
              idPrefix="settings"
              mandatory={false}
              onSubmit={handlePasswordSubmit}
            />
          </CardContent>
        </Card>
      </section>

      {/* Section C — Session & Sign Out */}
      <section aria-labelledby="settings-session-heading">
        <Card className="overflow-hidden">
          <SectionHeader
            id="settings-session-heading"
            icon="session"
            title="Session & Sign Out"
            description="End your Staff Portal session on this browser."
          />

          <CardContent className="max-sm:px-4! max-sm:pt-4! max-sm:pb-4! sm:px-6 sm:pt-5 sm:pb-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1">
                <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                  Current browser session
                </p>
                <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  Signing out clears your session on this browser only. Other browsers or
                  devices currently signed in to this shared account remain active until the
                  password is changed.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                className="w-full shrink-0 sm:w-auto hover:border-[var(--semantic-error-border)] hover:bg-[var(--semantic-error-bg)]/50 hover:text-[var(--semantic-error-text)]"
                onClick={() => onLogout?.()}
              >
                <SettingsIcon kind="signout" />
                <span>Sign Out</span>
              </Button>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Section D — Workspace Administration (MANAGEMENT only) */}
      {isManagement && (
        <section aria-labelledby="settings-admin-heading">
          <Card className="overflow-hidden">
            <SectionHeader
              id="settings-admin-heading"
              icon="admin"
              title="Workspace Administration"
              description="Open Management administration workspaces."
            />

            <CardContent className="max-sm:px-4! max-sm:pt-4! max-sm:pb-4! sm:px-6 sm:pt-5 sm:pb-6">
              <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                <button
                  type="button"
                  aria-label="Open Staff Accounts"
                  onClick={() => onNavigateAccounts?.()}
                  className="group flex min-h-[60px] w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-[background-color] duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)]/65 focus-visible:outline-2 focus-visible:outline-offset-[-2px] cursor-pointer"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/75 text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] group-hover:border-[var(--brand-pine-border)] group-hover:bg-[var(--brand-pine-tint)] group-hover:text-[var(--brand-pine)]">
                      <SettingsIcon kind="accounts" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-[var(--text-primary)]">
                        Staff Accounts
                      </span>
                      <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
                        Create, activate, deactivate, or reset shared staff accounts.
                      </span>
                    </span>
                  </span>
                  <SettingsIcon
                    kind="chevron"
                    className="h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-[color,transform] duration-[var(--duration-fast)] group-hover:translate-x-0.5 group-hover:text-[var(--brand-pine)]"
                  />
                </button>

                <button
                  type="button"
                  aria-label="Open Notifications"
                  onClick={() => onNavigateNotifications?.()}
                  className="group flex min-h-[60px] w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-[background-color] duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)]/65 focus-visible:outline-2 focus-visible:outline-offset-[-2px] cursor-pointer"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/75 text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] group-hover:border-[var(--brand-pine-border)] group-hover:bg-[var(--brand-pine-tint)] group-hover:text-[var(--brand-pine)]">
                      <SettingsIcon kind="notifications" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-[var(--text-primary)]">
                        Notifications
                      </span>
                      <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
                        Review email delivery status and retry failed notifications.
                      </span>
                    </span>
                  </span>
                  <SettingsIcon
                    kind="chevron"
                    className="h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-[color,transform] duration-[var(--duration-fast)] group-hover:translate-x-0.5 group-hover:text-[var(--brand-pine)]"
                  />
                </button>
              </div>
            </CardContent>
          </Card>
        </section>
      )}
    </div>
  );
}
