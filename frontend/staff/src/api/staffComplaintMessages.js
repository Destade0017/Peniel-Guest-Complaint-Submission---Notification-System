import { ApiError, requestJson } from "@shared/api/httpClient.js";

export { ApiError };

export async function fetchStaffComplaintMessages(
  token,
  complaintId,
  { after, before, limit, signal } = {}
) {
  const params = new URLSearchParams();
  if (after) params.set("after", after);
  if (before) params.set("before", before);
  if (limit !== undefined && limit !== null && limit !== "") {
    params.set("limit", String(limit));
  }
  const qs = params.toString() ? `?${params.toString()}` : "";

  const body = await requestJson(
    `/api/v1/staff/complaints/${encodeURIComponent(complaintId)}/messages${qs}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      ...(signal ? { signal } : {}),
    }
  );

  return {
    data: Array.isArray(body?.data) ? body.data : [],
    pageInfo: {
      hasMore: Boolean(body?.pageInfo?.hasMore),
      nextCursor: body?.pageInfo?.nextCursor ?? null,
      prevCursor: body?.pageInfo?.prevCursor ?? null,
      limit: Number(body?.pageInfo?.limit) || 50,
    },
    permissions: {
      canPost: Boolean(body?.permissions?.canPost),
      readOnlyReason: body?.permissions?.readOnlyReason ?? null,
    },
  };
}

export async function sendStaffComplaintMessage(
  token,
  complaintId,
  { body, clientRequestId, signal } = {}
) {
  const response = await requestJson(
    `/api/v1/staff/complaints/${encodeURIComponent(complaintId)}/messages`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ body, clientRequestId }),
      ...(signal ? { signal } : {}),
    }
  );

  return {
    message: response?.data ?? null,
    duplicate: Boolean(response?.duplicate),
  };
}
