import { requestJson } from "@shared/api/httpClient.js";

export async function fetchStaffNotificationStats(token) {
  const body = await requestJson("/api/v1/staff/notifications/stats", {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });
  return body.data;
}

export async function fetchStaffNotifications(token, filters = {}) {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.type) params.set("type", filters.type);
  if (filters.recipient) params.set("recipient", filters.recipient);
  if (filters.createdFrom) params.set("createdFrom", filters.createdFrom);
  if (filters.createdTo) params.set("createdTo", filters.createdTo);
  if (filters.page !== undefined && filters.page !== null && filters.page !== "") {
    params.set("page", String(filters.page));
  }
  if (filters.pageSize !== undefined && filters.pageSize !== null && filters.pageSize !== "") {
    params.set("pageSize", String(filters.pageSize));
  }

  const qs = params.toString() ? `?${params.toString()}` : "";
  const body = await requestJson(`/api/v1/staff/notifications${qs}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });

  const payload = body?.data || {};
  const items = Array.isArray(payload.items) ? payload.items : [];
  const requestedPage = Number(filters.page) > 0 ? Number(filters.page) : 1;
  const requestedPageSize = Number(filters.pageSize) > 0 ? Number(filters.pageSize) : 20;
  const rawPagination = payload.pagination;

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

export async function fetchStaffNotificationDetail(token, id) {
  const body = await requestJson(`/api/v1/staff/notifications/${encodeURIComponent(id)}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });
  return body.data;
}

export async function retryStaffNotification(token, id) {
  const body = await requestJson(`/api/v1/staff/notifications/${encodeURIComponent(id)}/retry`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  return body.data;
}
