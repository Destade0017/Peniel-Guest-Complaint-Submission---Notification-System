const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:5004").replace(
  /\/+$/,
  ""
);

export class ApiError extends Error {
  constructor(message, status, errors = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errors = errors;
  }
}

export async function requestJson(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });

  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    throw new ApiError(
      body?.message || "Request failed. Please try again.",
      response.status,
      body?.errors || null
    );
  }

  return body;
}

export async function fetchComplaintCategories() {
  const body = await requestJson("/api/v1/complaints/categories", { method: "GET" });
  return Array.isArray(body?.data) ? body.data : [];
}

export async function submitGuestComplaint(payload) {
  return requestJson("/api/v1/complaints", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function trackComplaintByToken(token) {
  const body = await requestJson(`/api/v1/tracking/token/${encodeURIComponent(token)}`, {
    method: "GET",
  });
  return body.data;
}

export async function lookupComplaintManual(reference, email) {
  const body = await requestJson("/api/v1/tracking/lookup", {
    method: "POST",
    body: JSON.stringify({ reference, email }),
  });
  return body.data;
}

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

export async function fetchStaffComplaints(token, filters = {}) {
  const params = new URLSearchParams();
  if (filters.departmentKey) params.set("departmentKey", filters.departmentKey);
  if (filters.status) params.set("status", filters.status);
  const qs = params.toString() ? `?${params.toString()}` : "";
  const body = await requestJson(`/api/v1/staff/complaints${qs}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });
  return body.data;
}

export async function fetchStaffComplaintDetail(token, id) {
  const body = await requestJson(`/api/v1/staff/complaints/${encodeURIComponent(id)}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });
  return body.data;
}

export async function updateStaffComplaintStatus(token, id, payload) {
  const body = await requestJson(`/api/v1/staff/complaints/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  return body.data;
}

export async function addStaffProgressUpdate(token, id, message) {
  const body = await requestJson(`/api/v1/staff/complaints/${encodeURIComponent(id)}/updates`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ message }),
  });
  return body.data;
}
