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
      <div className="staff-card-gold-top rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-5 py-5 shadow-[var(--shadow-xs)] sm:px-8 sm:py-8">
        {mandatory && (
          <div className="mb-4 flex items-center gap-3 sm:mb-6">
            <StaffBrandMark size="md" alt="Peniel Apartments" />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                Peniel Apartments
              </p>
              <p className="text-[12px] text-[var(--text-tertiary)]">Account Security</p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-[20px] font-semibold leading-tight tracking-[-0.025em] text-[var(--text-primary)] sm:text-[22px]">
              {mandatory ? "Password Update Required" : "Change Password"}
            </h1>
            <p className="mt-1 text-[13px] leading-snug text-[var(--text-secondary)] sm:mt-1.5 sm:text-[14px]">
              {mandatory
                ? "For security, you must replace your temporary password before accessing the Peniel Staff Portal."
                : `Update the password for ${user?.displayName || user?.email}.`}
            </p>
          </div>
          {mandatory && <Badge tone="warning">Action Required</Badge>}
        </div>

        <div className="mt-4 space-y-4 sm:mt-6 sm:space-y-5">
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
