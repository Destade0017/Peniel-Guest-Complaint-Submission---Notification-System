import { requestJson } from "@shared/api/httpClient.js";

export async function fetchStaffAccounts(token, filters = {}) {
  const params = new URLSearchParams();
  if (filters.role) params.set("role", filters.role);
  if (filters.isActive !== undefined && filters.isActive !== null && filters.isActive !== "") {
    params.set("isActive", String(filters.isActive));
  }
  if (filters.departmentKey) params.set("departmentKey", filters.departmentKey);
  if (filters.page !== undefined && filters.page !== null && filters.page !== "") {
    params.set("page", String(filters.page));
  }
  if (filters.pageSize !== undefined && filters.pageSize !== null && filters.pageSize !== "") {
    params.set("pageSize", String(filters.pageSize));
  }

  const qs = params.toString() ? `?${params.toString()}` : "";
  const body = await requestJson(`/api/v1/staff/accounts${qs}`, {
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
          totalPages: Number.isFinite(Number(rawPagination.totalPages))
            ? Number(rawPagination.totalPages)
            : items.length === 0
              ? 0
              : 1,
        }
      : {
          page: requestedPage,
          pageSize: requestedPageSize,
          total: items.length,
          totalPages: items.length === 0 ? 0 : 1,
        };

  return { items, pagination };
}

export async function fetchStaffAccountDetail(token, id) {
  const body = await requestJson(`/api/v1/staff/accounts/${encodeURIComponent(id)}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });
  return body.data;
}

export async function createStaffAccount(
  token,
  { email, displayName, role, departmentKey, temporaryPassword } = {}
) {
  const payload = {
    email,
    displayName,
    role,
    ...(role === "DEPARTMENT" && departmentKey ? { departmentKey } : {}),
    temporaryPassword,
  };
  const body = await requestJson("/api/v1/staff/accounts", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  return body.data;
}

export async function updateStaffAccount(token, id, { displayName } = {}) {
  const body = await requestJson(`/api/v1/staff/accounts/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ displayName }),
  });
  return body.data;
}

export async function deactivateStaffAccount(token, id) {
  const body = await requestJson(`/api/v1/staff/accounts/${encodeURIComponent(id)}/deactivate`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  return body.data;
}

export async function activateStaffAccount(token, id) {
  const body = await requestJson(`/api/v1/staff/accounts/${encodeURIComponent(id)}/activate`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  return body.data;
}

export async function resetStaffAccountPassword(token, id, { temporaryPassword } = {}) {
  const body = await requestJson(
    `/api/v1/staff/accounts/${encodeURIComponent(id)}/reset-password`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ temporaryPassword }),
    }
  );
  return body.data;
}
