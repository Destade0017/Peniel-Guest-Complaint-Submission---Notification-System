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

export async function fetchComplaintCategories() {
  const response = await fetch(`${API_BASE_URL}/api/v1/complaints/categories`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new ApiError("Unable to load complaint categories. Please try again.", response.status);
  }

  const body = await response.json();
  return Array.isArray(body?.data) ? body.data : [];
}

export async function submitGuestComplaint(payload) {
  const response = await fetch(`${API_BASE_URL}/api/v1/complaints`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });

  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    throw new ApiError(
      body?.message || "We could not submit your complaint right now. Please try again.",
      response.status,
      body?.errors || null
    );
  }

  return body;
}
