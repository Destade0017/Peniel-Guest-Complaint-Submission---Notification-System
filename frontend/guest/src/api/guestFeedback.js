import { ApiError, requestJson } from "@shared/api/httpClient.js";

export { ApiError };

export async function submitGuestFeedback(payload) {
  return requestJson("/api/v1/feedback", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
