import { useEffect, useRef, useState } from "react";
import { ChangePasswordForm } from "../components/account/ChangePasswordForm.jsx";
import { formatDepartmentLabel } from "./StaffDashboardPage.jsx";
import {
  Alert,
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
  const [passwordSuccessMessage, setPasswordSuccessMessage] = useState("");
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
    setPasswordSuccessMessage("");
    const result = await onSubmitPasswordChange?.(payload);
    if (isMountedRef.current && result?.ok) {
      setPasswordSuccessMessage(
        "Password updated successfully. All other active sessions using this shared account have been signed out."
      );
    }
    return result;
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <header className="space-y-1">
        <h1
          id="staff-settings-heading"
          className="text-2xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-[28px]"
        >
          Settings
        </h1>
        <p className="text-[14px] text-[var(--text-secondary)]">
          Manage your shared staff account details, password security, and current browser
          session.
        </p>
      </header>

      {/* Section A — Shared Account Overview */}
      <section aria-labelledby="settings-account-heading">
        <Card className="overflow-hidden">
          <CardHeader className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] pb-4">
            <CardTitle id="settings-account-heading">Shared Account Overview</CardTitle>
            <CardDescription>
              Read-only details for the shared account currently signed in.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5 pt-5">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 text-[13px] sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                  Account Name
                </dt>
                <dd className="mt-1 font-medium text-[var(--text-primary)] break-words">
                  {user?.displayName || "—"}
                </dd>
              </div>

              <div className="min-w-0">
                <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                  Sign-In Email
                </dt>
                <dd className="mt-1 font-medium text-[var(--text-primary)] break-words">
                  {renderWrappableEmail(user?.email)}
                </dd>
              </div>

              <div className="min-w-0">
                <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                  Role
                </dt>
                <dd className="mt-1.5">
                  <Badge tone={roleMeta.tone} dot={false}>
                    {roleMeta.label}
                  </Badge>
                </dd>
              </div>

              {isDepartment && (
                <div className="min-w-0">
                  <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                    Assigned Department
                  </dt>
                  <dd className="mt-1 font-medium text-[var(--text-primary)] break-words">
                    {assignedDepartmentLabel}
                  </dd>
                </div>
              )}

              <div className="min-w-0">
                <dt className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                  Account Type
                </dt>
                <dd className="mt-1 font-medium text-[var(--text-primary)]">
                  Shared Staff Account
                </dd>
              </div>
            </dl>

            <div className="space-y-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/65 px-4 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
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
          </CardContent>
        </Card>
      </section>

      {/* Section B — Password & Security */}
      <section aria-labelledby="settings-security-heading">
        <Card className="overflow-hidden">
          <CardHeader className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] pb-4">
            <CardTitle id="settings-security-heading">Password &amp; Security</CardTitle>
            <CardDescription>
              Update the password for this shared staff account.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5 pt-5">
            <Alert tone="info">
              Changing this password immediately signs out all other active browsers and
              devices using this shared account.
            </Alert>

            <ChangePasswordForm
              idPrefix="settings"
              mandatory={false}
              onSubmit={handlePasswordSubmit}
              successMessage={passwordSuccessMessage}
            />
          </CardContent>
        </Card>
      </section>

      {/* Section C — Session & Sign Out */}
      <section aria-labelledby="settings-session-heading">
        <Card className="overflow-hidden">
          <CardHeader className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] pb-4">
            <CardTitle id="settings-session-heading">Session &amp; Sign Out</CardTitle>
            <CardDescription>
              End your Staff Portal session on this browser.
            </CardDescription>
          </CardHeader>

          <CardContent className="pt-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                Signing out clears your session on this browser only. Other browsers or
                devices currently signed in to this shared account remain active until the
                password is changed.
              </p>
              <Button
                type="button"
                variant="secondary"
                className="w-full shrink-0 sm:w-auto"
                onClick={() => onLogout?.()}
              >
                Sign Out
              </Button>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Section D — Workspace Administration (MANAGEMENT only) */}
      {isManagement && (
        <section aria-labelledby="settings-admin-heading">
          <Card className="overflow-hidden">
            <CardHeader className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] pb-4">
              <CardTitle id="settings-admin-heading">Workspace Administration</CardTitle>
              <CardDescription>
                Open Management administration workspaces.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-3 pt-5">
              <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Staff Accounts
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    Create, activate, deactivate, or reset shared staff accounts.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="w-full shrink-0 sm:w-auto"
                  onClick={() => onNavigateAccounts?.()}
                >
                  Open Staff Accounts
                </Button>
              </div>

              <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Notifications
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    Review email delivery status and retry failed notifications.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="w-full shrink-0 sm:w-auto"
                  onClick={() => onNavigateNotifications?.()}
                >
                  Open Notifications
                </Button>
              </div>
            </CardContent>
          </Card>
        </section>
      )}
    </div>
  );
}
