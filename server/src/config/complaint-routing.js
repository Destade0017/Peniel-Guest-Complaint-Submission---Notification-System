import { z } from "zod";
import { env } from "./env.js";

const emailValidator = z.string().trim().toLowerCase().email();

export const COMPLAINT_BLOCKS = Object.freeze(["ELIM", "BETHANY", "EBENEZER"]);

function resolveDeptEmail(configuredValue, nonProdPlaceholder) {
  if (configuredValue) return configuredValue;
  return env.NODE_ENV === "production" ? null : nonProdPlaceholder;
}

/**
 * 10 canonical assignable operational departments (v2.2).
 * FRONT_DESK is non-assignable (role-based) and is intentionally excluded here.
 * Placeholders are used only in non-production environments; production requires
 * explicit canonical DEPT_*_EMAIL variables and never substitutes *@example.com.
 */
export const CANONICAL_DEPARTMENTS = Object.freeze({
  PPCM: Object.freeze({
    name: "People, Process and Culture Management (PPCM)",
    email: resolveDeptEmail(env.DEPT_PPCM_EMAIL, "ppcm@example.com"),
    headEmail: resolveDeptEmail(env.DEPT_PPCM_HEAD_EMAIL, "ppcm.head@example.com"),
  }),
  OPERATIONS: Object.freeze({
    name: "Operations",
    email: resolveDeptEmail(env.DEPT_OPERATIONS_EMAIL, "operations@example.com"),
    headEmail: resolveDeptEmail(env.DEPT_OPERATIONS_HEAD_EMAIL, "operations.head@example.com"),
  }),
  IT: Object.freeze({
    name: "IT",
    email: resolveDeptEmail(env.DEPT_IT_EMAIL, "it@example.com"),
    headEmail: resolveDeptEmail(env.DEPT_IT_HEAD_EMAIL, "it.head@example.com"),
  }),
  SECURITY: Object.freeze({
    name: "Security",
    email: resolveDeptEmail(env.DEPT_SECURITY_EMAIL, "security@example.com"),
    headEmail: resolveDeptEmail(env.DEPT_SECURITY_HEAD_EMAIL, "security.head@example.com"),
  }),
  ACCOUNTS: Object.freeze({
    name: "Accounts",
    email: resolveDeptEmail(env.DEPT_ACCOUNTS_EMAIL, "accounts@example.com"),
    headEmail: resolveDeptEmail(env.DEPT_ACCOUNTS_HEAD_EMAIL, "accounts.head@example.com"),
  }),
  AUDIT: Object.freeze({
    name: "Audit",
    email: resolveDeptEmail(env.DEPT_AUDIT_EMAIL, "audit@example.com"),
    headEmail: resolveDeptEmail(env.DEPT_AUDIT_HEAD_EMAIL, "audit.head@example.com"),
  }),
  FOOD_AND_BEVERAGE: Object.freeze({
    name: "Food and Beverage",
    email: resolveDeptEmail(env.DEPT_FOOD_AND_BEVERAGE_EMAIL, "food.beverage@example.com"),
    headEmail: resolveDeptEmail(
      env.DEPT_FOOD_AND_BEVERAGE_HEAD_EMAIL,
      "food.beverage.head@example.com"
    ),
  }),
  LAUNDRY: Object.freeze({
    name: "Laundry",
    email: resolveDeptEmail(env.DEPT_LAUNDRY_EMAIL, "laundry@example.com"),
    headEmail: resolveDeptEmail(env.DEPT_LAUNDRY_HEAD_EMAIL, "laundry.head@example.com"),
  }),
  HOUSEKEEPING: Object.freeze({
    name: "Housekeeping",
    email: resolveDeptEmail(env.DEPT_HOUSEKEEPING_EMAIL, "housekeeping@example.com"),
    headEmail: resolveDeptEmail(env.DEPT_HOUSEKEEPING_HEAD_EMAIL, "housekeeping.head@example.com"),
  }),
  FACILITY: Object.freeze({
    name: "Facility",
    email: resolveDeptEmail(env.DEPT_FACILITY_EMAIL, "facility@example.com"),
    headEmail: resolveDeptEmail(env.DEPT_FACILITY_HEAD_EMAIL, "facility.head@example.com"),
  }),
});

/**
 * Legacy v1 department map preserved temporarily for seed-staff.js backward compatibility.
 * Not used for new v2.2 category routing.
 */
export const DEPARTMENTS = Object.freeze({
  MAINTENANCE: Object.freeze({
    name: "Maintenance",
    email: env.DEPT_MAINTENANCE_EMAIL || "maintenance@example.com",
    headEmail: env.DEPT_MAINTENANCE_HEAD_EMAIL || "maintenance.head@example.com",
  }),
  HOUSEKEEPING: CANONICAL_DEPARTMENTS.HOUSEKEEPING,
  RESERVATIONS: Object.freeze({
    name: "Reservations",
    email: env.DEPT_RESERVATIONS_EMAIL || "reservations@example.com",
    headEmail: env.DEPT_RESERVATIONS_HEAD_EMAIL || "reservations.head@example.com",
  }),
  FINANCE: Object.freeze({
    name: "Finance",
    email: env.DEPT_FINANCE_EMAIL || "finance@example.com",
    headEmail: env.DEPT_FINANCE_HEAD_EMAIL || "finance.head@example.com",
  }),
  OPERATIONS: CANONICAL_DEPARTMENTS.OPERATIONS,
  SECURITY: CANONICAL_DEPARTMENTS.SECURITY,
  FACILITIES: Object.freeze({
    name: "Facilities",
    email: env.DEPT_FACILITIES_EMAIL || "facilities@example.com",
    headEmail: env.DEPT_FACILITIES_HEAD_EMAIL || "facilities.head@example.com",
  }),
});

/**
 * 12 approved v2.2 guest complaint categories and their suggested canonical departments.
 * Categories suggest a department only; Management retains final assignment authority.
 * OTHER_NOT_LISTED has no automatic suggestion (departmentKey: null).
 */
export const CATEGORIES = Object.freeze([
  Object.freeze({
    key: "ROOM_CLEANLINESS_HOUSEKEEPING",
    label: "Room Cleanliness & Housekeeping",
    departmentKey: "HOUSEKEEPING",
  }),
  Object.freeze({
    key: "MAINTENANCE_FACILITIES",
    label: "Maintenance & Facilities",
    departmentKey: "FACILITY",
  }),
  Object.freeze({
    key: "FOOD_DINING",
    label: "Food & Dining",
    departmentKey: "FOOD_AND_BEVERAGE",
  }),
  Object.freeze({
    key: "LAUNDRY_SERVICES",
    label: "Laundry Services",
    departmentKey: "LAUNDRY",
  }),
  Object.freeze({
    key: "STAFF_CONDUCT_PROFESSIONALISM",
    label: "Staff Conduct & Professionalism",
    departmentKey: "PPCM",
  }),
  Object.freeze({
    key: "SECURITY_SAFETY",
    label: "Security & Safety",
    departmentKey: "SECURITY",
  }),
  Object.freeze({
    key: "INTERNET_TECHNOLOGY",
    label: "Internet & Technology",
    departmentKey: "IT",
  }),
  Object.freeze({
    key: "BILLING_PAYMENTS",
    label: "Billing & Payments",
    departmentKey: "ACCOUNTS",
  }),
  Object.freeze({
    key: "RESERVATIONS_ACCOMMODATION",
    label: "Reservations & Accommodation",
    departmentKey: "OPERATIONS",
  }),
  Object.freeze({
    key: "GENERAL_SERVICE_OPERATIONS",
    label: "General Service & Operations",
    departmentKey: "OPERATIONS",
  }),
  Object.freeze({
    key: "SUSPECTED_IRREGULARITIES",
    label: "Suspected Irregularities",
    departmentKey: "AUDIT",
  }),
  Object.freeze({
    key: "OTHER_NOT_LISTED",
    label: "Other / Not Listed",
    departmentKey: null,
  }),
]);

/**
 * Historical v1 category display labels preserved read-only so legacy complaints remain readable
 * without silently remapping legacy categories to new ones (Q-3).
 */
export const LEGACY_CATEGORY_LABELS = Object.freeze({
  MAINTENANCE_ELECTRICAL: "Maintenance / Electrical",
  HOUSEKEEPING_CLEANING: "Housekeeping / Cleaning",
  PLUMBING_WATER: "Plumbing / Water Supply",
  RESERVATIONS_BOOKING: "Reservations / Booking",
  PAYMENT_BILLING: "Payment / Billing",
  STAFF_CONDUCT: "Staff Conduct / Customer Service",
  SECURITY_SAFETY: "Security / Safety",
  FACILITIES_AMENITIES: "Facilities / Amenities",
  GENERAL_OTHER: "General Complaint / Other",
});

export const CATEGORY_KEYS = Object.freeze(CATEGORIES.map((c) => c.key));

/**
 * Validate at startup that every canonical department has a valid primary email address,
 * every supplied non-empty department head email is valid (head email is optional CC),
 * every non-null category suggestion maps to an existing canonical department,
 * and at least one valid management recipient is configured.
 */
export function validateRoutingConfiguration(
  departments = CANONICAL_DEPARTMENTS,
  categories = CATEGORIES,
  managementCc = env.MANAGEMENT_CC_EMAILS
) {
  for (const [key, dept] of Object.entries(departments)) {
    if (!emailValidator.safeParse(dept.email).success) {
      throw new Error(`Invalid department email for ${key}`);
    }
    if (dept.headEmail !== undefined && dept.headEmail !== null) {
      if (typeof dept.headEmail !== "string") {
        throw new Error(`Invalid department head email for ${key}`);
      }
      if (
        dept.headEmail.trim().length > 0 &&
        !emailValidator.safeParse(dept.headEmail).success
      ) {
        throw new Error(`Invalid department head email for ${key}`);
      }
    }
  }

  for (const category of categories) {
    if (category.departmentKey !== null && !departments[category.departmentKey]) {
      throw new Error(
        `Category ${category.key} maps to unknown canonical department ${category.departmentKey}`
      );
    }
  }

  if (!Array.isArray(managementCc) || managementCc.length === 0) {
    throw new Error("At least one management recipient must be configured");
  }
  for (const address of managementCc) {
    if (!emailValidator.safeParse(address).success) {
      throw new Error("Invalid management email address");
    }
  }
}

validateRoutingConfiguration();

export function getPublicCategories() {
  return CATEGORIES.map(({ key, label }) => ({ key, label }));
}

export function getCategoryLabel(categoryKey) {
  const match = CATEGORIES.find((c) => c.key === categoryKey);
  if (match) return match.label;
  return LEGACY_CATEGORY_LABELS[categoryKey] || categoryKey;
}

/**
 * Resolve validated, deduplicated Management notification recipients from MANAGEMENT_CC_EMAILS.
 * Returns { to, cc } in the format expected by the notification outbox.
 */
export function resolveManagementRecipients({ managementCc = env.MANAGEMENT_CC_EMAILS } = {}) {
  if (!Array.isArray(managementCc)) {
    throw new Error("At least one valid management recipient must be configured");
  }

  const normalizedMgmt = [];
  const seen = new Set();
  for (const rawEmail of managementCc) {
    const parsed = emailValidator.safeParse(rawEmail);
    if (!parsed.success) {
      throw new Error("Invalid management email address");
    }
    if (!seen.has(parsed.data)) {
      seen.add(parsed.data);
      normalizedMgmt.push(parsed.data);
    }
  }

  if (normalizedMgmt.length === 0) {
    throw new Error("At least one valid management recipient must be configured");
  }

  return {
    to: normalizedMgmt[0],
    cc: normalizedMgmt.slice(1),
  };
}

/**
 * Resolve validated, deduplicated department recipients for an assignable canonical department.
 * Rejects unknown, inactive, or non-assignable departments (including FRONT_DESK).
 * Returns { departmentKey, departmentName, to, cc }.
 */
export function resolveDepartmentRecipients(
  departmentKey,
  { departments = CANONICAL_DEPARTMENTS } = {}
) {
  const key = typeof departmentKey === "string" ? departmentKey.trim().toUpperCase() : "";
  if (!key || key === "FRONT_DESK" || !Object.prototype.hasOwnProperty.call(departments, key)) {
    throw new Error(`Department "${key || "(empty)"}" is not an assignable canonical department`);
  }

  const dept = departments[key];
  if (!dept || dept.isActive === false || dept.isAssignable === false) {
    throw new Error(`Department "${key}" is inactive or not assignable`);
  }

  if (typeof dept.email !== "string" || dept.email.trim().length === 0) {
    throw new Error(`Department email is not configured for ${key}`);
  }
  const primaryParsed = emailValidator.safeParse(dept.email);
  if (!primaryParsed.success) {
    throw new Error(`Invalid department email for ${key}`);
  }

  const cc = [];
  if (dept.headEmail !== undefined && dept.headEmail !== null) {
    if (typeof dept.headEmail !== "string") {
      throw new Error(`Invalid department head email for ${key}`);
    }
    if (dept.headEmail.trim().length > 0) {
      const headParsed = emailValidator.safeParse(dept.headEmail);
      if (!headParsed.success) {
        throw new Error(`Invalid department head email for ${key}`);
      }
      if (headParsed.data !== primaryParsed.data) {
        cc.push(headParsed.data);
      }
    }
  }

  return {
    departmentKey: key,
    departmentName: dept.name || key,
    to: primaryParsed.data,
    cc,
  };
}

/**
 * Resolve a server-approved v2.2 category key into a suggested canonical department
 * and Management-only submission notification recipients (Q-11).
 * Never assigns a department and never includes department email recipients at submission.
 */
export function resolveRouting(
  categoryKey,
  { departments = CANONICAL_DEPARTMENTS, managementCc = env.MANAGEMENT_CC_EMAILS } = {}
) {
  const category = CATEGORIES.find((c) => c.key === categoryKey);
  if (!category) return null;

  const suggestedDepartmentKey = category.departmentKey;
  const suggestedDept = suggestedDepartmentKey ? departments[suggestedDepartmentKey] : null;
  if (suggestedDepartmentKey !== null && !suggestedDept) {
    return null;
  }

  const { to, cc } = resolveManagementRecipients({ managementCc });

  return {
    category: { key: category.key, label: category.label },
    suggestedDepartmentKey,
    suggestedDepartmentName: suggestedDept ? suggestedDept.name : null,
    to,
    cc,
  };
}
