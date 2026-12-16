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

function hasAuthorizationHeader(headers) {
  if (!headers) return false;
  if (typeof Headers !== "undefined" && headers instanceof Headers) {
    return headers.has("authorization");
  }
  if (Array.isArray(headers)) {
    return headers.some(
      ([key, value]) =>
        typeof key === "string" &&
        key.toLowerCase() === "authorization" &&
        Boolean(value)
    );
  }
  return Object.entries(headers).some(
    ([key, value]) =>
      key.toLowerCase() === "authorization" && Boolean(value)
  );
}

export async function requestJson(path, options = {}) {
  const isAuthenticated = hasAuthorizationHeader(options.headers);
  const fetchOptions = {
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
    ...(isAuthenticated ? { cache: "no-store" } : {}),
  };

  const response = await fetch(`${API_BASE_URL}${path}`, fetchOptions);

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
  if (filters.page !== undefined && filters.page !== null && filters.page !== "") {
    params.set("page", String(filters.page));
  }
  if (filters.pageSize !== undefined && filters.pageSize !== null && filters.pageSize !== "") {
    params.set("pageSize", String(filters.pageSize));
  }
  const qs = params.toString() ? `?${params.toString()}` : "";
  const body = await requestJson(`/api/v1/staff/complaints${qs}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });

  const items = Array.isArray(body?.data) ? body.data : [];
  const requestedPage = Number(filters.page) > 0 ? Number(filters.page) : 1;
  const requestedPageSize = Number(filters.pageSize) > 0 ? Number(filters.pageSize) : 20;
  const rawPagination = body?.pagination;
  const pagination =
    rawPagination && typeof rawPagination === "object"
      ? {
          page: Number(rawPagination.page) || requestedPage,
          pageSize: Number(rawPagination.pageSize) || requestedPageSize,
          total: Number.isFinite(Number(rawPagination.total))
            ? Number(rawPagination.total)
            : items.length,
          totalPages: Math.max(1, Number(rawPagination.totalPages) || 1),
        }
      : {
          page: requestedPage,
          pageSize: requestedPageSize,
          total: items.length,
          totalPages: 1,
        };

  return { items, pagination };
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

export async function addStaffProgressUpdate(token, id, payloadOrMessage) {
  const payload =
    typeof payloadOrMessage === "string"
      ? { message: payloadOrMessage }
      : {
          message: payloadOrMessage?.message,
          ...(payloadOrMessage?.visibility ? { visibility: payloadOrMessage.visibility } : {}),
          ...(payloadOrMessage?.kind ? { kind: payloadOrMessage.kind } : {}),
        };
  const body = await requestJson(`/api/v1/staff/complaints/${encodeURIComponent(id)}/updates`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  return body.data;
}

export async function assignStaffComplaint(token, id, { departmentKey, note, reason } = {}) {
  const payload = {
    departmentKey,
    ...(note ? { note } : {}),
    ...(reason ? { reason } : {}),
  };
  const body = await requestJson(`/api/v1/staff/complaints/${encodeURIComponent(id)}/assign`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  return body.data;
}

export async function reassignStaffComplaint(token, id, { departmentKey, reason } = {}) {
  const body = await requestJson(`/api/v1/staff/complaints/${encodeURIComponent(id)}/reassign`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ departmentKey, reason }),
  });
  return body.data;
}

export async function rejectStaffComplaint(token, id, { reason } = {}) {
  const body = await requestJson(`/api/v1/staff/complaints/${encodeURIComponent(id)}/reject`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ reason }),
  });
  return body.data;
}

export async function startStaffComplaintWork(token, id) {
  const body = await requestJson(`/api/v1/staff/complaints/${encodeURIComponent(id)}/start-work`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  return body.data;
}

export async function submitStaffComplaintResolution(token, id, { summary } = {}) {
  const body = await requestJson(`/api/v1/staff/complaints/${encodeURIComponent(id)}/resolutions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ summary }),
  });
  return body.data;
}

export async function approveStaffComplaintResolution(token, id, { reviewNote } = {}) {
  const payload = reviewNote ? { reviewNote } : {};
  const body = await requestJson(
    `/api/v1/staff/complaints/${encodeURIComponent(id)}/resolutions/approve`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    }
  );
  return body.data;
}

export async function returnStaffComplaintResolution(token, id, { reviewNote } = {}) {
  const body = await requestJson(
    `/api/v1/staff/complaints/${encodeURIComponent(id)}/resolutions/return`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reviewNote }),
    }
  );
  return body.data;
}

export async function sendStaffGuestCommunication(
  token,
  id,
  { subject, bodyText, clientRequestId } = {}
) {
  const body = await requestJson(
    `/api/v1/staff/complaints/${encodeURIComponent(id)}/guest-communications`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ subject, bodyText, clientRequestId }),
    }
  );
  return {
    communication: body.data,
    duplicate: Boolean(body.duplicate),
  };
}

export async function dismissStaffAwaitingCommunication(token, id) {
  const body = await requestJson(
    `/api/v1/staff/complaints/${encodeURIComponent(id)}/dismiss-awaiting-communication`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  return body.data;
}

export async function escalateStaffComplaint(token, id, { reason } = {}) {
  const body = await requestJson(
    `/api/v1/staff/complaints/${encodeURIComponent(id)}/escalate`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason }),
    }
  );
  return body.data;
}

export async function acknowledgeStaffComplaintEscalation(token, id) {
  const body = await requestJson(
    `/api/v1/staff/complaints/${encodeURIComponent(id)}/escalation/acknowledge`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  return body.data;
}

export async function requestStaffManagementAttention(
  token,
  id,
  { reason, clientRequestId } = {}
) {
  const body = await requestJson(
    `/api/v1/staff/complaints/${encodeURIComponent(id)}/request-management-attention`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason, clientRequestId }),
    }
  );
  return {
    complaint: body.data,
    notificationId: body.notificationId || null,
    duplicate: Boolean(body.duplicate),
  };
}

export async function revokeStaffComplaintTrackingToken(token, id) {
  const body = await requestJson(
    `/api/v1/staff/complaints/${encodeURIComponent(id)}/tracking-token/revoke`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  return body.data;
}

export async function regenerateStaffComplaintTrackingToken(token, id) {
  const body = await requestJson(
    `/api/v1/staff/complaints/${encodeURIComponent(id)}/tracking-token/regenerate`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  return body.data;
}

export async function anonymiseStaffComplaint(token, id) {
  const body = await requestJson(
    `/api/v1/staff/complaints/${encodeURIComponent(id)}/anonymise`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  return body.data;
}
