import { ApiError, requestJson } from "@shared/api/httpClient.js";

export { ApiError };

export async function staffLogin(email, password) {
  const body = await requestJson("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  return body.data;
}

export async function fetchStaffMe(token) {
  const body = await requestJson("/api/v1/auth/me", {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });
  return body.data;
}

export async function changeStaffPassword(token, { currentPassword, newPassword }) {
  return requestJson("/api/v1/auth/change-password", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function executeStaffPasswordChange({
  token,
  currentPassword,
  newPassword,
  clearFields,
  onPasswordChanged,
  onLogout,
  stayOnCurrentRoute = false,
}) {
  try {
    await changeStaffPassword(token, {
      currentPassword,
      newPassword,
    });

    // Immediately clear password values from component state after success
    clearFields?.();

    const rotated = await onPasswordChanged?.({
      newPassword,
      stayOnCurrentRoute,
    });
    return { ok: rotated !== false };
  } catch (err) {
    if (err instanceof ApiError) {
      const msg = err.message || "Could not update password.";
      const isWrongCurrentPassword =
        err.status === 401 && /current password is incorrect/i.test(msg);

      if (err.status === 401 && !isWrongCurrentPassword) {
        clearFields?.();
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
