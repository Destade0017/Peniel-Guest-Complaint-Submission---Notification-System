import { executeStaffPasswordChange } from "../api/staffAuth.js";
import { ChangePasswordForm } from "../components/account/ChangePasswordForm.jsx";
import {
  Alert,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@shared/components/ui/index.js";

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
    <div className="mx-auto w-full max-w-lg">
      <Card className="overflow-hidden">
        <CardHeader className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] pb-5 sm:px-7 sm:pt-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>
              {mandatory ? "Password Update Required" : "Change Password"}
            </CardTitle>
            {mandatory && <Badge tone="warning">Action Required</Badge>}
          </div>
          <CardDescription>
            {mandatory
              ? "For security, you must replace your temporary password before accessing the Peniel Staff Portal."
              : `Update the password for ${user?.displayName || user?.email}.`}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5 pt-6 pb-7 sm:px-7 sm:pt-7">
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
        </CardContent>
      </Card>
    </div>
  );
}
