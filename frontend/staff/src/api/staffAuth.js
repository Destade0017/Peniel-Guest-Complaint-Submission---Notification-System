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
