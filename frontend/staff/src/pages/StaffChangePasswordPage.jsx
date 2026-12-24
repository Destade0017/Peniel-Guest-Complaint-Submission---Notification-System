import { ApiError, changeStaffPassword } from "../api/staffAuth.js";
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
    try {
      await changeStaffPassword(token, {
        currentPassword,
        newPassword,
      });

      // Immediately clear password values from component state after success
      clearFields();

      await onPasswordChanged?.({ newPassword });
      return { ok: true };
    } catch (err) {
      if (err instanceof ApiError) {
        const msg = err.message || "Could not update password.";
        const isWrongCurrentPassword =
          err.status === 401 && /current password is incorrect/i.test(msg);

        if (err.status === 401 && !isWrongCurrentPassword) {
          clearFields();
          onLogout?.("Your session has expired. Please sign in again.");
          return { ok: false };
        }

        if (isWrongCurrentPassword) {
          return {
            ok: false,
            formError: msg,
            fieldErrors: { currentPassword: msg },
            focusField: "currentPassword",
          };
        }

        return {
          ok: false,
          formError: msg,
          fieldErrors: err.errors && typeof err.errors === "object" ? err.errors : undefined,
        };
      }

      return {
        ok: false,
        formError:
          "We could not reach the server to update your password. Please try again.",
      };
    }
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
