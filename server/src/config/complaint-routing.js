import { z } from "zod";
import { env } from "./env.js";

const emailValidator = z.string().trim().toLowerCase().email();

export const DEPARTMENTS = Object.freeze({
  MAINTENANCE: Object.freeze({
    name: "Maintenance",
    email: env.DEPT_MAINTENANCE_EMAIL || "maintenance@example.com",
    headEmail: env.DEPT_MAINTENANCE_HEAD_EMAIL || "maintenance.head@example.com",
  }),
  HOUSEKEEPING: Object.freeze({
    name: "Housekeeping",
    email: env.DEPT_HOUSEKEEPING_EMAIL || "housekeeping@example.com",
    headEmail: env.DEPT_HOUSEKEEPING_HEAD_EMAIL || "housekeeping.head@example.com",
  }),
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
  OPERATIONS: Object.freeze({
    name: "Operations",
    email: env.DEPT_OPERATIONS_EMAIL || "operations@example.com",
    headEmail: env.DEPT_OPERATIONS_HEAD_EMAIL || "operations.head@example.com",
  }),
  SECURITY: Object.freeze({
    name: "Security",
    email: env.DEPT_SECURITY_EMAIL || "security@example.com",
    headEmail: env.DEPT_SECURITY_HEAD_EMAIL || "security.head@example.com",
  }),
  FACILITIES: Object.freeze({
    name: "Facilities",
    email: env.DEPT_FACILITIES_EMAIL || "facilities@example.com",
    headEmail: env.DEPT_FACILITIES_HEAD_EMAIL || "facilities.head@example.com",
  }),
});

export const CATEGORIES = Object.freeze([
  Object.freeze({
    key: "MAINTENANCE_ELECTRICAL",
    label: "Maintenance / Electrical",
    departmentKey: "MAINTENANCE",
  }),
  Object.freeze({
    key: "HOUSEKEEPING_CLEANING",
    label: "Housekeeping / Cleaning",
    departmentKey: "HOUSEKEEPING",
  }),
  Object.freeze({
    key: "PLUMBING_WATER",
    label: "Plumbing / Water Supply",
    departmentKey: "MAINTENANCE",
  }),
  Object.freeze({
    key: "RESERVATIONS_BOOKING",
    label: "Reservations / Booking",
    departmentKey: "RESERVATIONS",
  }),
  Object.freeze({
    key: "PAYMENT_BILLING",
    label: "Payment / Billing",
    departmentKey: "FINANCE",
  }),
  Object.freeze({
    key: "STAFF_CONDUCT",
    label: "Staff Conduct / Customer Service",
    departmentKey: "OPERATIONS",
  }),
  Object.freeze({
    key: "SECURITY_SAFETY",
    label: "Security / Safety",
    departmentKey: "SECURITY",
  }),
  Object.freeze({
    key: "FACILITIES_AMENITIES",
    label: "Facilities / Amenities",
    departmentKey: "FACILITIES",
  }),
  Object.freeze({
    key: "GENERAL_OTHER",
    label: "General Complaint / Other",
    departmentKey: "OPERATIONS",
  }),
]);

export const CATEGORY_KEYS = Object.freeze(CATEGORIES.map((c) => c.key));

/**
 * Validate at startup that every configured department has valid email addresses
 * and every category maps to an existing department.
 */
export function validateRoutingConfiguration(
  departments = DEPARTMENTS,
  categories = CATEGORIES,
  managementCc = env.MANAGEMENT_CC_EMAILS
) {
  for (const [key, dept] of Object.entries(departments)) {
    if (!emailValidator.safeParse(dept.email).success) {
      throw new Error(`Invalid department email for ${key}`);
    }
    if (!emailValidator.safeParse(dept.headEmail).success) {
      throw new Error(`Invalid department head email for ${key}`);
    }
  }

  for (const category of categories) {
    if (!departments[category.departmentKey]) {
      throw new Error(
        `Category ${category.key} maps to unknown department ${category.departmentKey}`
      );
    }
  }

  if (!Array.isArray(managementCc) || managementCc.length === 0) {
    throw new Error("At least one management CC recipient must be configured");
  }
  for (const address of managementCc) {
    if (!emailValidator.safeParse(address).success) {
      throw new Error("Invalid management CC email address");
    }
  }
}

validateRoutingConfiguration();

export function getPublicCategories() {
  return CATEGORIES.map(({ key, label }) => ({ key, label }));
}

export function getCategoryLabel(categoryKey) {
  const match = CATEGORIES.find((c) => c.key === categoryKey);
  return match ? match.label : categoryKey;
}

/**
 * Resolve a server-approved category key into department & email recipients.
 * Returns null if the category is not in the server allowlist.
 */
export function resolveRouting(
  categoryKey,
  { departments = DEPARTMENTS, managementCc = env.MANAGEMENT_CC_EMAILS } = {}
) {
  const category = CATEGORIES.find((c) => c.key === categoryKey);
  if (!category) return null;

  const department = departments[category.departmentKey];
  if (!department) return null;

  const to = department.email.trim().toLowerCase();
  const cc = [
    ...new Set([
      department.headEmail.trim().toLowerCase(),
      ...managementCc.map((email) => email.trim().toLowerCase()),
    ]),
  ].filter((email) => email !== to);

  return {
    category: { key: category.key, label: category.label },
    departmentKey: category.departmentKey,
    departmentName: department.name,
    to,
    cc,
  };
}
