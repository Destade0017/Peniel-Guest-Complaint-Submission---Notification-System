export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5004"
).replace(/\/+$/, "");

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
