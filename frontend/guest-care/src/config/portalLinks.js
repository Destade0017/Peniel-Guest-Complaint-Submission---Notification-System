export const DEFAULT_LOCAL_GUEST_PORTAL_URL = "http://localhost:5173";
export const DEFAULT_LOCAL_STAFF_PORTAL_URL = "http://localhost:5175";
export const DEFAULT_PROD_GUEST_PORTAL_URL = "https://guest.penielapartments.com";
export const DEFAULT_PROD_STAFF_PORTAL_URL = "https://staff.penielapartments.com";

function normalizeOrigin(rawUrl, fallback) {
  const trimmed = typeof rawUrl === "string" ? rawUrl.trim() : "";
  const candidate = trimmed || fallback;
  return candidate.replace(/\/+$/, "");
}

export function resolvePortalLinks(env = import.meta.env) {
  const isProd = Boolean(env?.PROD);
  const guestOrigin = normalizeOrigin(
    env?.VITE_GUEST_PORTAL_URL,
    isProd ? DEFAULT_PROD_GUEST_PORTAL_URL : DEFAULT_LOCAL_GUEST_PORTAL_URL
  );
  const staffOrigin = normalizeOrigin(
    env?.VITE_STAFF_PORTAL_URL,
    isProd ? DEFAULT_PROD_STAFF_PORTAL_URL : DEFAULT_LOCAL_STAFF_PORTAL_URL
  );

  return Object.freeze({
    guestOrigin,
    staffOrigin,
    submitComplaintUrl: `${guestOrigin}/`,
    trackComplaintUrl: `${guestOrigin}/track`,
    shareFeedbackUrl: `${guestOrigin}/feedback`,
    staffLoginUrl: `${staffOrigin}/login`,
  });
}

export const PORTAL_LINKS = resolvePortalLinks();
