import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChangePasswordForm } from "../components/account/ChangePasswordForm.jsx";

describe("ChangePasswordForm", () => {
  it("supports Show/Hide password visibility toggles independently without submitting the form", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ChangePasswordForm onSubmit={onSubmit} />);

    const currentInput = screen.getByLabelText(/Current Password/i);
    const newInput = screen.getByLabelText(/^New Password/i);
    const confirmInput = screen.getByLabelText(/Confirm New Password/i);

    expect(currentInput).toHaveAttribute("type", "password");
    expect(newInput).toHaveAttribute("type", "password");
    expect(confirmInput).toHaveAttribute("type", "password");

    const toggleButtons = screen.getAllByRole("button", { name: "Show" });
    expect(toggleButtons).toHaveLength(3);

    await user.click(toggleButtons[0]);
    expect(currentInput).toHaveAttribute("type", "text");
    expect(newInput).toHaveAttribute("type", "password");
    expect(confirmInput).toHaveAttribute("type", "password");

    await user.click(toggleButtons[1]);
    expect(newInput).toHaveAttribute("type", "text");

    await user.click(toggleButtons[2]);
    expect(confirmInput).toHaveAttribute("type", "text");

    await user.click(screen.getAllByRole("button", { name: "Hide" })[0]);
    expect(currentInput).toHaveAttribute("type", "password");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("renders Sign Out without Cancel in mandatory mode, and renders Cancel conditionally in voluntary mode", async () => {
    const user = userEvent.setup();
    const onLogout = vi.fn();
    const onCancel = vi.fn();

    const { rerender } = render(
      <ChangePasswordForm
        mandatory
        onSubmit={vi.fn()}
        onCancel={onCancel}
        onLogout={onLogout}
      />
    );

    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
    const signOutBtn = screen.getByRole("button", { name: "Sign Out" });
    await user.click(signOutBtn);
    expect(onLogout).toHaveBeenCalledTimes(1);

    rerender(
      <ChangePasswordForm
        mandatory={false}
        onSubmit={vi.fn()}
        onCancel={onCancel}
        onLogout={onLogout}
      />
    );

    expect(screen.queryByRole("button", { name: "Sign Out" })).not.toBeInTheDocument();
    const cancelBtn = screen.getByRole("button", { name: "Cancel" });
    await user.click(cancelBtn);
    expect(onCancel).toHaveBeenCalledTimes(1);

    rerender(<ChangePasswordForm mandatory={false} onSubmit={vi.fn()} />);

    expect(screen.queryByRole("button", { name: "Sign Out" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
  });

  it("validates empty current password, weak new password, matching current password, and confirmation mismatch without calling onSubmit", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(<ChangePasswordForm onSubmit={onSubmit} />);

    const currentInput = screen.getByLabelText(/Current Password/i);
    const newInput = screen.getByLabelText(/^New Password/i);
    const confirmInput = screen.getByLabelText(/Confirm New Password/i);
    const submitBtn = screen.getByRole("button", { name: "Update Password" });

    // 1. Empty current password & weak new password -> focuses first invalid field
    await user.type(newInput, "short");
    await user.type(confirmInput, "short");
    await user.click(submitBtn);

    expect(await screen.findByText("Current password is required.")).toBeInTheDocument();
    expect(screen.getByText("Password must be at least 12 characters.")).toBeInTheDocument();
    expect(
      screen.getByText("Please correct the highlighted fields below.")
    ).toBeInTheDocument();
    expect(currentInput).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();

    // 2. Weak new password (missing special char) -> focuses #new-password
    await user.type(currentInput, "CurrentPass123!");
    await user.clear(newInput);
    await user.type(newInput, "ValidLengthPass12");
    await user.clear(confirmInput);
    await user.type(confirmInput, "ValidLengthPass12");
    await user.click(submitBtn);

    expect(
      await screen.findByText("Password must include at least one special character.")
    ).toBeInTheDocument();
    expect(newInput).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();

    // 3. New password identical to current password -> focuses #new-password
    await user.clear(newInput);
    await user.type(newInput, "CurrentPass123!");
    await user.clear(confirmInput);
    await user.type(confirmInput, "CurrentPass123!");
    await user.click(submitBtn);

    expect(
      await screen.findByText("New password must be different from your current password.")
    ).toBeInTheDocument();
    expect(newInput).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();

    // 4. Confirmation mismatch -> focuses #confirm-password
    await user.clear(newInput);
    await user.type(newInput, "BrandNewPass123!");
    await user.clear(confirmInput);
    await user.type(confirmInput, "DifferentPass123!");
    await user.click(submitBtn);

    expect(
      await screen.findByText("New password and confirmation do not match.")
    ).toBeInTheDocument();
    expect(confirmInput).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("blocks duplicate submissions while pending, disables inputs, and clears all password fields via clearFields()", async () => {
    const user = userEvent.setup();
    let resolveSubmit;
    const onSubmit = vi.fn(
      ({ clearFields }) =>
        new Promise((resolve) => {
          resolveSubmit = () => {
            clearFields();
            resolve({ ok: true });
          };
        })
    );

    render(<ChangePasswordForm onSubmit={onSubmit} />);

    const currentInput = screen.getByLabelText(/Current Password/i);
    const newInput = screen.getByLabelText(/^New Password/i);
    const confirmInput = screen.getByLabelText(/Confirm New Password/i);
    const submitBtn = screen.getByRole("button", { name: "Update Password" });

    await user.type(currentInput, "OldPass!2026");
    await user.type(newInput, "NewStrongPass!2026");
    await user.type(confirmInput, "NewStrongPass!2026");

    await user.click(submitBtn);
    await user.click(submitBtn);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(currentInput).toBeDisabled();
    expect(newInput).toBeDisabled();
    expect(confirmInput).toBeDisabled();
    expect(screen.getByRole("button", { name: /Updating password/i })).toBeDisabled();

    resolveSubmit();

    await waitFor(() => {
      expect(currentInput).toBeEnabled();
      expect(currentInput).toHaveValue("");
      expect(newInput).toHaveValue("");
      expect(confirmInput).toHaveValue("");
    });
  });

  it("restores focus to #current-password after async error result and does not steal focus during subsequent typing", async () => {
    const user = userEvent.setup();
    let resolveSubmit;
    const onSubmit = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveSubmit = resolve;
        })
    );

    render(<ChangePasswordForm onSubmit={onSubmit} />);

    const currentInput = screen.getByLabelText(/Current Password/i);
    const newInput = screen.getByLabelText(/^New Password/i);
    const confirmInput = screen.getByLabelText(/Confirm New Password/i);

    await user.type(currentInput, "WrongOld!2026");
    await user.type(newInput, "ValidNew!2026");
    await user.type(confirmInput, "ValidNew!2026");
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    expect(currentInput).toBeDisabled();

    resolveSubmit({
      ok: false,
      formError: "Current password is incorrect.",
      fieldErrors: { currentPassword: "Current password is incorrect." },
      focusField: "currentPassword",
    });

    await waitFor(() => {
      expect(currentInput).toBeEnabled();
      expect(currentInput).toHaveAttribute("aria-invalid", "true");
      expect(currentInput).toHaveFocus();
    });

    expect(document.getElementById("current-password-error")).toHaveTextContent(
      "Current password is incorrect."
    );

    // Moving focus to #new-password and typing clears the top formError without pulling focus back
    await user.click(newInput);
    await user.type(newInput, "X");
    expect(newInput).toHaveFocus();
    expect(screen.getAllByText("Current password is incorrect.")).toHaveLength(1);
    expect(document.getElementById("current-password-error")).toHaveTextContent(
      "Current password is incorrect."
    );
  });

  it("clears field error and form error when typing into the invalid field", async () => {
    const user = userEvent.setup();

    render(<ChangePasswordForm onSubmit={vi.fn()} />);

    const currentInput = screen.getByLabelText(/Current Password/i);
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    expect(await screen.findByText("Current password is required.")).toBeInTheDocument();
    expect(
      screen.getByText("Please correct the highlighted fields below.")
    ).toBeInTheDocument();

    await user.type(currentInput, "a");

    expect(screen.queryByText("Current password is required.")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Please correct the highlighted fields below.")
    ).not.toBeInTheDocument();
  });

  it("supports idPrefix and successMessage for embedded reuse", () => {
    render(
      <ChangePasswordForm
        idPrefix="settings"
        successMessage="Your password has been updated."
        submitLabel="Save Password"
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByLabelText(/Current Password/i)).toHaveAttribute(
      "id",
      "settings-current-password"
    );
    expect(screen.getByLabelText(/^New Password/i)).toHaveAttribute(
      "id",
      "settings-new-password"
    );
    expect(screen.getByLabelText(/Confirm New Password/i)).toHaveAttribute(
      "id",
      "settings-confirm-password"
    );
    expect(screen.getByText("Your password has been updated.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save Password" })).toBeInTheDocument();
  });
});
