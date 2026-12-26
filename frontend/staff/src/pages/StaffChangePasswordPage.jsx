import { executeStaffPasswordChange } from "../api/staffAuth.js";
import { StaffBrandMark } from "../components/StaffBrandMark.jsx";
import { ChangePasswordForm } from "../components/account/ChangePasswordForm.jsx";
import { Alert, Badge } from "@shared/components/ui/index.js";

export function StaffChangePasswordPage({
  token,
  user,
  mandatory = false,
  onPasswordChanged,
  onCancel,
  onLogout,
}) {
  async function handlePasswordSubmit({ currentPassword, newPassword, clearFields }) {
    return executeStaffPasswordChange({
      token,
      currentPassword,
      newPassword,
      clearFields,
      onPasswordChanged,
      onLogout,
      stayOnCurrentRoute: false,
    });
  }

  return (
    <div className="mx-auto w-full max-w-[480px]">
      <div className="staff-card-gold-top rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-6 py-7 shadow-[var(--shadow-xs)] sm:px-8 sm:py-8">
        {mandatory && (
          <div className="mb-6 flex items-center gap-3">
            <StaffBrandMark size="md" alt="Peniel Serviced Apartments" />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                Peniel Serviced Apartments
              </p>
              <p className="text-[12px] text-[var(--text-tertiary)]">Account Security</p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.025em] text-[var(--text-primary)]">
              {mandatory ? "Password Update Required" : "Change Password"}
            </h1>
            <p className="mt-1.5 text-[14px] text-[var(--text-secondary)]">
              {mandatory
                ? "For security, you must replace your temporary password before accessing the Peniel Staff Portal."
                : `Update the password for ${user?.displayName || user?.email}.`}
            </p>
          </div>
          {mandatory && <Badge tone="warning">Action Required</Badge>}
        </div>

        <div className="mt-6 space-y-5">
          {mandatory && (
            <Alert tone="warning" title="Portal access paused until password is updated">
              All other staff routes remain locked until your new password is saved.
            </Alert>
          )}

          <ChangePasswordForm
            mandatory={mandatory}
            onSubmit={handlePasswordSubmit}
            onCancel={onCancel}
            onLogout={onLogout}
          />
        </div>
      </div>
    </div>
  );
}
