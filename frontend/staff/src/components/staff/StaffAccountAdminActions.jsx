import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Input,
  Modal,
} from "@shared/components/ui/index.js";

function validateTemporaryPassword(password) {
  if (!password) return "Temporary password is required.";
  if (password.length < 12) return "Password must be at least 12 characters.";
  if (password.length > 128) return "Password must be 128 characters or fewer.";
  if (!/[A-Z]/.test(password)) return "Password must include at least one uppercase letter.";
  if (!/[a-z]/.test(password)) return "Password must include at least one lowercase letter.";
  if (!/[0-9]/.test(password)) return "Password must include at least one number.";
  if (!/[^A-Za-z0-9]/.test(password)) {
    return "Password must include at least one special character.";
  }
  return "";
}

export function StaffAccountAdminActions({
  account,
  currentUserId,
  busyAction,
  fieldErrors = {},
  onUpdateDisplayName,
  onActivate,
  onDeactivate,
  onResetPassword,
}) {
  const isBusy = Boolean(busyAction);
  const isSelfAccount = Boolean(currentUserId && account.id === currentUserId);

  // Edit profile (displayName only)
  const [displayName, setDisplayName] = useState(account.displayName || "");
  const [editErrors, setEditErrors] = useState({});

  // Lifecycle confirmation dialogs
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [activateOpen, setActivateOpen] = useState(false);

  // Reset password modal
  const [resetOpen, setResetOpen] = useState(false);
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetErrors, setResetErrors] = useState({});

  useEffect(() => {
    setDisplayName(account.displayName || "");
  }, [account.displayName]);

  // Clear temporary password inputs on unmount as defense-in-depth
  useEffect(() => {
    return () => {
      setTemporaryPassword("");
      setConfirmPassword("");
    };
  }, []);

  async function handleEditSubmit(event) {
    event.preventDefault();
    if (isBusy) return;

    const trimmed = displayName.trim();
    if (trimmed.length < 2) {
      setEditErrors({ displayName: "Display name must be at least 2 characters." });
      return;
    }
    if (trimmed.length > 100) {
      setEditErrors({ displayName: "Display name must be 100 characters or fewer." });
      return;
    }

    setEditErrors({});
    await onUpdateDisplayName({ displayName: trimmed });
  }

  async function handleConfirmDeactivate() {
    if (isBusy) return;
    await onDeactivate();
    setDeactivateOpen(false);
  }

  async function handleConfirmActivate() {
    if (isBusy) return;
    await onActivate();
    setActivateOpen(false);
  }

  function handleCloseResetModal() {
    if (busyAction === "reset-password") return;
    setTemporaryPassword("");
    setConfirmPassword("");
    setResetErrors({});
    setResetOpen(false);
  }

  async function handleResetSubmit(event) {
    event.preventDefault();
    if (isBusy) return;

    const errs = {};
    const pwErr = validateTemporaryPassword(temporaryPassword);
    if (pwErr) errs.temporaryPassword = pwErr;
    if (!confirmPassword) {
      errs.confirmPassword = "Please confirm the temporary password.";
    } else if (confirmPassword !== temporaryPassword) {
      errs.confirmPassword = "Temporary passwords do not match.";
    }

    if (Object.keys(errs).length > 0) {
      setResetErrors(errs);
      return;
    }

    setResetErrors({});
    const res = await onResetPassword({ temporaryPassword });
    if (res?.ok) {
      setTemporaryPassword("");
      setConfirmPassword("");
      setResetOpen(false);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* 1. Edit Permitted Profile Details */}
      <Card className="rounded-xl">
        <CardHeader className="border-b border-[var(--border-hairline)] max-sm:px-4! max-sm:pt-4! max-sm:pb-3.5! sm:px-6 sm:pt-6 sm:pb-4">
          <CardTitle className="max-sm:text-[15px]! leading-snug sm:text-[18px]">Edit Account Profile</CardTitle>
          <CardDescription className="max-sm:text-[12.5px]! leading-snug sm:text-[14px] sm:leading-relaxed">
            Only the display name can be updated. Role and department are immutable after creation.
          </CardDescription>
        </CardHeader>
        <CardContent className="max-sm:px-4! max-sm:pt-4! max-sm:pb-4! sm:px-6 sm:pt-5 sm:pb-6">
          <form onSubmit={handleEditSubmit} noValidate className="space-y-4">
            <Input
              id="edit-account-display-name"
              label="Display Name"
              required
              value={displayName}
              disabled={isBusy}
              error={editErrors.displayName || fieldErrors.displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                setEditErrors({});
              }}
            />

            <Button
              type="submit"
              variant="primary"
              loading={busyAction === "update"}
              disabled={isBusy}
            >
              Save Display Name
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* 2. Account Status & Password Reset */}
      <div className="space-y-4 sm:space-y-6">
        <Card className="rounded-xl">
          <CardHeader className="border-b border-[var(--border-hairline)] max-sm:px-4! max-sm:pt-4! max-sm:pb-3.5! sm:px-6 sm:pt-6 sm:pb-4">
            <CardTitle className="max-sm:text-[15px]! leading-snug sm:text-[18px]">Account Status</CardTitle>
            <CardDescription className="max-sm:text-[12.5px]! leading-snug sm:text-[14px] sm:leading-relaxed">
              {account.isActive
                ? "Deactivating an account immediately revokes its active sessions and prevents sign-in."
                : "Activating this account restores sign-in access and clears any login lockout."}
            </CardDescription>
          </CardHeader>
          <CardContent className="max-sm:px-4! max-sm:pt-4! max-sm:pb-4! space-y-4 sm:px-6 sm:pt-5 sm:pb-6">
            {account.isActive ? (
              <>
                {isSelfAccount && (
                  <Alert tone="info">
                    You are currently signed in with this account. Self-deactivation is not
                    permitted.
                  </Alert>
                )}
                <Button
                  variant="danger"
                  loading={busyAction === "deactivate"}
                  disabled={isBusy || isSelfAccount}
                  onClick={() => setDeactivateOpen(true)}
                >
                  Deactivate Account
                </Button>
              </>
            ) : (
              <Button
                variant="primary"
                loading={busyAction === "activate"}
                disabled={isBusy}
                onClick={() => setActivateOpen(true)}
              >
                Activate Account
              </Button>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-xl">
          <CardHeader className="border-b border-[var(--border-hairline)] max-sm:px-4! max-sm:pt-4! max-sm:pb-3.5! sm:px-6 sm:pt-6 sm:pb-4">
            <CardTitle className="max-sm:text-[15px]! leading-snug sm:text-[18px]">Password Reset</CardTitle>
            <CardDescription className="max-sm:text-[12.5px]! leading-snug sm:text-[14px] sm:leading-relaxed">
              Assign a new temporary password. All active sessions for this account will be
              immediately revoked, and the user will be forced to change their password on next
              sign-in.
            </CardDescription>
          </CardHeader>
          <CardContent className="max-sm:px-4! max-sm:pt-4! max-sm:pb-4! sm:px-6 sm:pt-5 sm:pb-6">
            <Button
              variant="secondary"
              loading={busyAction === "reset-password"}
              disabled={isBusy}
              onClick={() => {
                setTemporaryPassword("");
                setConfirmPassword("");
                setResetErrors({});
                setResetOpen(true);
              }}
            >
              Reset Account Password
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Deactivate Confirmation */}
      <ConfirmDialog
        open={deactivateOpen}
        onClose={() => setDeactivateOpen(false)}
        onConfirm={handleConfirmDeactivate}
        title="Deactivate staff account?"
        description={`Deactivating ${account.displayName} (${account.email}) immediately revokes all active sessions and prevents future sign-in until reactivated. Historical audit records are preserved.`}
        confirmLabel="Confirm Deactivation"
        confirmVariant="danger"
        loading={busyAction === "deactivate"}
      />

      {/* Activate Confirmation */}
      <ConfirmDialog
        open={activateOpen}
        onClose={() => setActivateOpen(false)}
        onConfirm={handleConfirmActivate}
        title="Activate staff account?"
        description={`Activating ${account.displayName} (${account.email}) restores sign-in access and clears any temporary login lockout. Previously revoked sessions remain invalid.`}
        confirmLabel="Confirm Activation"
        confirmVariant="primary"
        loading={busyAction === "activate"}
      />

      {/* Reset Password Modal */}
      <Modal
        open={resetOpen}
        onClose={handleCloseResetModal}
        title="Reset Staff Account Password"
        description={`Set a new temporary password for ${account.displayName} (${account.email}).`}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={handleCloseResetModal}
              disabled={busyAction === "reset-password"}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="reset-account-password-form"
              variant="danger"
              loading={busyAction === "reset-password"}
              disabled={isBusy}
            >
              Confirm Password Reset
            </Button>
          </>
        }
      >
        <form
          id="reset-account-password-form"
          onSubmit={handleResetSubmit}
          noValidate
          className="space-y-4"
        >
          <Alert tone="warning" title="Immediate session revocation">
            Resetting this password immediately signs out all active sessions for this account,
            clears any login lockout, and requires the user to choose a new password on next
            sign-in.
          </Alert>

          <Input
            id="reset-temp-password"
            type="password"
            label="New Temporary Password"
            autoComplete="new-password"
            required
            value={temporaryPassword}
            disabled={isBusy}
            hint="Minimum 12 characters with uppercase, lowercase, number, and special character."
            error={resetErrors.temporaryPassword || fieldErrors.temporaryPassword}
            onChange={(e) => {
              setTemporaryPassword(e.target.value);
              setResetErrors((prev) => ({ ...prev, temporaryPassword: undefined }));
            }}
          />

          <Input
            id="reset-confirm-temp-password"
            type="password"
            label="Confirm New Temporary Password"
            autoComplete="new-password"
            required
            value={confirmPassword}
            disabled={isBusy}
            error={resetErrors.confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              setResetErrors((prev) => ({ ...prev, confirmPassword: undefined }));
            }}
          />
        </form>
      </Modal>
    </div>
  );
}
