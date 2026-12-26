import { useEffect, useRef, useState } from "react";
import { Alert, Button, Input } from "@shared/components/ui/index.js";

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

function PasswordVisibilityToggle({ visible, onToggle, disabled, fieldLabel, inputId }) {
  return (
    <button
      type="button"
      aria-controls={inputId}
      aria-pressed={visible}
      title={visible ? `Hide ${fieldLabel}` : `Show ${fieldLabel}`}
      disabled={disabled}
      onClick={onToggle}
      className="rounded-[6px] px-2 py-1 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted-surface)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[var(--border-focus)] cursor-pointer transition-colors duration-[var(--duration-fast)]"
    >
      {visible ? "Hide" : "Show"}
    </button>
  );
}

export function ChangePasswordForm({
  onSubmit,
  mandatory = false,
  onCancel,
  onLogout,
  submitLabel = "Update Password",
  submittingLabel = "Updating password...",
  successMessage = "",
  idPrefix = "",
}) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [focusRequestId, setFocusRequestId] = useState(0);

  const currentRef = useRef(null);
  const newRef = useRef(null);
  const confirmRef = useRef(null);
  const submittingRef = useRef(false);
  const pendingFocusFieldRef = useRef(null);

  const currentId = idPrefix ? `${idPrefix}-current-password` : "current-password";
  const newId = idPrefix ? `${idPrefix}-new-password` : "new-password";
  const confirmId = idPrefix ? `${idPrefix}-confirm-password` : "confirm-password";

  const showCancelButton = !mandatory && typeof onCancel === "function";
  const hasSecondaryAction = mandatory || showCancelButton;

  useEffect(() => {
    if (!submitting && pendingFocusFieldRef.current) {
      const targetField = pendingFocusFieldRef.current;
      pendingFocusFieldRef.current = null;
      if (targetField === "currentPassword") {
        currentRef.current?.focus();
      } else if (targetField === "newPassword") {
        newRef.current?.focus();
      } else if (targetField === "confirmPassword") {
        confirmRef.current?.focus();
      }
    }
  }, [submitting, focusRequestId]);

  function clearFields() {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowCurrent(false);
    setShowNew(false);
    setShowConfirm(false);
  }

  function clearField(name) {
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: undefined }));
    }
    if (formError) setFormError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submittingRef.current || submitting) return;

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

    submittingRef.current = true;
    setSubmitting(true);
    setFormError("");
    setFieldErrors({});

    try {
      const result = await onSubmit?.({
        currentPassword,
        newPassword,
        clearFields,
      });

      if (result?.formError) {
        setFormError(result.formError);
      }
      if (result?.fieldErrors && typeof result.fieldErrors === "object") {
        setFieldErrors(result.fieldErrors);
      }
      if (result?.focusField) {
        pendingFocusFieldRef.current = result.focusField;
        setFocusRequestId((prev) => prev + 1);
      }
    } catch {
      setFormError(
        "We could not reach the server to update your password. Please try again."
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {successMessage && <Alert tone="success">{successMessage}</Alert>}
      {formError && <Alert tone="error">{formError}</Alert>}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Input
          ref={currentRef}
          id={currentId}
          name="currentPassword"
          type={showCurrent ? "text" : "password"}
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
          endAdornment={
            <PasswordVisibilityToggle
              visible={showCurrent}
              disabled={submitting}
              fieldLabel="current password"
              inputId={currentId}
              onToggle={() => setShowCurrent((prev) => !prev)}
            />
          }
        />

        <Input
          ref={newRef}
          id={newId}
          name="newPassword"
          type={showNew ? "text" : "password"}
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
          endAdornment={
            <PasswordVisibilityToggle
              visible={showNew}
              disabled={submitting}
              fieldLabel="new password"
              inputId={newId}
              onToggle={() => setShowNew((prev) => !prev)}
            />
          }
        />

        <Input
          ref={confirmRef}
          id={confirmId}
          name="confirmPassword"
          type={showConfirm ? "text" : "password"}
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
          endAdornment={
            <PasswordVisibilityToggle
              visible={showConfirm}
              disabled={submitting}
              fieldLabel="confirm new password"
              inputId={confirmId}
              onToggle={() => setShowConfirm((prev) => !prev)}
            />
          }
        />

        <div
          className={`flex flex-col-reverse gap-2.5 border-t border-[var(--border-hairline)] pt-5 sm:flex-row sm:items-center ${
            hasSecondaryAction ? "sm:justify-between" : "sm:justify-end"
          }`}
        >
          {mandatory ? (
            <Button
              variant="ghost"
              disabled={submitting}
              onClick={() => onLogout?.()}
            >
              Sign Out
            </Button>
          ) : showCancelButton ? (
            <Button
              variant="secondary"
              disabled={submitting}
              onClick={onCancel}
            >
              Cancel
            </Button>
          ) : null}

          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={submitting}
            className="w-full sm:w-auto sm:min-w-[164px]"
          >
            {submitting ? submittingLabel : submitLabel}
          </Button>
        </div>
      </form>
    </div>
  );
}
