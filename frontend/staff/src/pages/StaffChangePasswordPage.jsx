import { useEffect, useRef, useState } from "react";
import { ApiError, changeStaffPassword } from "../api/staffAuth.js";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@shared/components/ui/index.js";

function validateNewPassword(newPassword, currentPassword) {
  if (!newPassword) return "New password is required.";
  if (newPassword.length < 12) return "Password must be at least 12 characters.";
  if (newPassword.length > 128) return "Password must be 128 characters or fewer.";
  if (!/[A-Z]/.test(newPassword)) return "Password must include at least one uppercase letter.";
  if (!/[a-z]/.test(newPassword)) return "Password must include at least one lowercase letter.";
  if (!/[0-9]/.test(newPassword)) return "Password must include at least one number.";
  if (!/[^A-Za-z0-9]/.test(newPassword)) {
    return "Password must include at least one special character.";
  }
  if (currentPassword && newPassword === currentPassword) {
    return "New password must be different from your current password.";
  }
  return "";
}

export function StaffChangePasswordPage({
  token,
  user,
  mandatory = false,
  onPasswordChanged,
  onCancel,
  onLogout,
}) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const currentRef = useRef(null);
  const newRef = useRef(null);
  const confirmRef = useRef(null);
  const pendingCurrentFocusRef = useRef(false);

  useEffect(() => {
    if (!submitting && pendingCurrentFocusRef.current) {
      pendingCurrentFocusRef.current = false;
      currentRef.current?.focus();
    }
  }, [submitting, fieldErrors.currentPassword]);

  function clearField(name) {
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: undefined }));
    }
    if (formError) setFormError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    const errors = {};
    if (!currentPassword) {
      errors.currentPassword = "Current password is required.";
    }
    const policyError = validateNewPassword(newPassword, currentPassword);
    if (policyError) {
      errors.newPassword = policyError;
    }
    if (!confirmPassword) {
      errors.confirmPassword = "Please confirm your new password.";
    } else if (confirmPassword !== newPassword) {
      errors.confirmPassword = "New password and confirmation do not match.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("Please correct the highlighted fields below.");
      if (errors.currentPassword) {
        currentRef.current?.focus();
      } else if (errors.newPassword) {
        newRef.current?.focus();
      } else if (errors.confirmPassword) {
        confirmRef.current?.focus();
      }
      return;
    }

    setSubmitting(true);
    setFormError("");
    setFieldErrors({});

    const nextPasswordValue = newPassword;

    try {
      await changeStaffPassword(token, {
        currentPassword,
        newPassword: nextPasswordValue,
      });

      // Immediately clear password values from component state after success
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");

      await onPasswordChanged?.({ newPassword: nextPasswordValue });
    } catch (err) {
      if (err instanceof ApiError) {
        const msg = err.message || "Could not update password.";
        const isWrongCurrentPassword =
          err.status === 401 && /current password is incorrect/i.test(msg);

        if (err.status === 401 && !isWrongCurrentPassword) {
          setCurrentPassword("");
          setNewPassword("");
          setConfirmPassword("");
          onLogout?.("Your session has expired. Please sign in again.");
          return;
        }

        setFormError(msg);
        if (isWrongCurrentPassword) {
          pendingCurrentFocusRef.current = true;
          setFieldErrors({ currentPassword: msg });
        } else if (err.errors && typeof err.errors === "object") {
          setFieldErrors(err.errors);
        }
      } else {
        setFormError(
          "We could not reach the server to update your password. Please try again."
        );
      }
    } finally {
      setSubmitting(false);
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

          {formError && <Alert tone="error">{formError}</Alert>}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <Input
              ref={currentRef}
              id="current-password"
              name="currentPassword"
              type="password"
              label="Current Password"
              autoComplete="current-password"
              required
              value={currentPassword}
              disabled={submitting}
              error={fieldErrors.currentPassword}
              onChange={(e) => {
                setCurrentPassword(e.target.value);
                clearField("currentPassword");
              }}
            />

            <Input
              ref={newRef}
              id="new-password"
              name="newPassword"
              type="password"
              label="New Password"
              autoComplete="new-password"
              required
              value={newPassword}
              disabled={submitting}
              error={fieldErrors.newPassword}
              hint="Minimum 12 characters with uppercase, lowercase, number, and special character."
              onChange={(e) => {
                setNewPassword(e.target.value);
                clearField("newPassword");
              }}
            />

            <Input
              ref={confirmRef}
              id="confirm-password"
              name="confirmPassword"
              type="password"
              label="Confirm New Password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              disabled={submitting}
              error={fieldErrors.confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                clearField("confirmPassword");
              }}
            />

            <div className="flex flex-col-reverse gap-2.5 border-t border-[var(--border-hairline)] pt-5 sm:flex-row sm:items-center sm:justify-between">
              {mandatory ? (
                <Button
                  variant="ghost"
                  disabled={submitting}
                  onClick={() => onLogout?.()}
                >
                  Sign Out
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  disabled={submitting}
                  onClick={onCancel}
                >
                  Cancel
                </Button>
              )}

              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={submitting}
                className="w-full sm:w-auto sm:min-w-[164px]"
              >
                {submitting ? "Updating password..." : "Update Password"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
