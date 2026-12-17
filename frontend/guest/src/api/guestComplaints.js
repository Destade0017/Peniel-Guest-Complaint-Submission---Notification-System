import { ApiError, requestJson } from "@shared/api/httpClient.js";

export { ApiError };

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
