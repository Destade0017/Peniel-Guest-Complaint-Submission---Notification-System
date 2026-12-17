import { ApiError, requestJson } from "@shared/api/httpClient.js";

export { ApiError };

function buildQuery(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      qs.set(key, String(value));
    }
  });
  const str = qs.toString();
  return str ? `?${str}` : "";
}

export async function fetchStaffFeedback(token, filters = {}) {
  const qs = buildQuery({
    status: filters.status,
    topic: filters.topic,
    kind: filters.kind,
    from: filters.from,
    to: filters.to,
    reference: filters.reference,
    page: filters.page,
    pageSize: filters.pageSize,
  });

  const body = await requestJson(`/api/v1/staff/feedback${qs}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });
  return body.data;
}

export async function fetchStaffFeedbackDetail(token, id) {
  const body = await requestJson(`/api/v1/staff/feedback/${encodeURIComponent(id)}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });
  return body.data;
}

export async function addStaffFeedbackNote(token, id, note) {
  const body = await requestJson(`/api/v1/staff/feedback/${encodeURIComponent(id)}/notes`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ note }),
  });
  return body.data;
}

export async function updateStaffFeedbackStatus(token, id, payload) {
  const body = await requestJson(`/api/v1/staff/feedback/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  return body.data;
}

export async function archiveStaffFeedback(token, id, payload = {}) {
  const body = await requestJson(`/api/v1/staff/feedback/${encodeURIComponent(id)}/archive`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  return body.data;
}

export async function reopenStaffFeedback(token, id, payload = {}) {
  const body = await requestJson(`/api/v1/staff/feedback/${encodeURIComponent(id)}/reopen`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  return body.data;
}
