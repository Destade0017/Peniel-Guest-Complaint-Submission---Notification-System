import { ApiError, requestJson } from "./complaints.js";

export { ApiError };

const ALLOWED_LIST_FILTERS = Object.freeze([
  "page",
  "pageSize",
  "status",
  "topic",
  "kind",
  "from",
  "to",
  "reference",
]);

function authHeaders(token) {
  return { Authorization: `Bearer ${token}` };
}

export async function submitGuestFeedback(payload) {
  return requestJson("/api/v1/feedback", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchStaffFeedback(token, filters = {}) {
  const params = new URLSearchParams();
  for (const key of ALLOWED_LIST_FILTERS) {
    const value = filters?.[key];
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  }
  const qs = params.toString() ? `?${params.toString()}` : "";
  const body = await requestJson(`/api/v1/staff/feedback${qs}`, {
    method: "GET",
    headers: authHeaders(token),
  });
  return body.data;
}

export async function fetchStaffFeedbackDetail(token, id) {
  const body = await requestJson(`/api/v1/staff/feedback/${encodeURIComponent(id)}`, {
    method: "GET",
    headers: authHeaders(token),
  });
  return body.data;
}

export async function addStaffFeedbackNote(token, id, note) {
  const body = await requestJson(`/api/v1/staff/feedback/${encodeURIComponent(id)}/notes`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ note }),
  });
  return body.data;
}

export async function updateStaffFeedbackStatus(token, id, { status, note } = {}) {
  const payload = note !== undefined ? { status, note } : { status };
  const body = await requestJson(`/api/v1/staff/feedback/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return body.data;
}

export async function archiveStaffFeedback(token, id, { note } = {}) {
  const payload = note !== undefined ? { note } : {};
  const body = await requestJson(`/api/v1/staff/feedback/${encodeURIComponent(id)}/archive`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return body.data;
}

export async function reopenStaffFeedback(token, id, { note } = {}) {
  const payload = note !== undefined ? { note } : {};
  const body = await requestJson(`/api/v1/staff/feedback/${encodeURIComponent(id)}/reopen`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return body.data;
}
