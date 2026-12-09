export const DEPARTMENTS = {
  MAINTENANCE: {
    name: "Maintenance",
    email: "maintenance@example.com",
    headEmail: "maintenance.head@example.com",
  },
  HOUSEKEEPING: {
    name: "Housekeeping",
    email: "housekeeping@example.com",
    headEmail: "housekeeping.head@example.com",
  },
  RESERVATIONS: {
    name: "Reservations",
    email: "reservations@example.com",
    headEmail: "reservations.head@example.com",
  },
  FINANCE: {
    name: "Finance",
    email: "finance@example.com",
    headEmail: "finance.head@example.com",
  },
  OPERATIONS: {
    name: "Operations",
    email: "operations@example.com",
    headEmail: "operations.head@example.com",
  },
  SECURITY: {
    name: "Security",
    email: "security@example.com",
    headEmail: "security.head@example.com",
  },
  FACILITIES: {
    name: "Facilities",
    email: "facilities@example.com",
    headEmail: "facilities.head@example.com",
  },
};

export const CATEGORIES = [
  { key: "MAINTENANCE_ELECTRICAL", label: "Maintenance / Electrical", departmentKey: "MAINTENANCE" },
  { key: "HOUSEKEEPING_CLEANING", label: "Housekeeping / Cleaning", departmentKey: "HOUSEKEEPING" },
  { key: "PLUMBING_WATER", label: "Plumbing / Water Supply", departmentKey: "MAINTENANCE" },
  { key: "RESERVATIONS_BOOKING", label: "Reservations / Booking", departmentKey: "RESERVATIONS" },
  { key: "PAYMENT_BILLING", label: "Payment / Billing", departmentKey: "FINANCE" },
  { key: "STAFF_CONDUCT", label: "Staff Conduct / Customer Service", departmentKey: "OPERATIONS" },
  { key: "SECURITY_SAFETY", label: "Security / Safety", departmentKey: "SECURITY" },
  { key: "FACILITIES_AMENITIES", label: "Facilities / Amenities", departmentKey: "FACILITIES" },
  { key: "GENERAL_OTHER", label: "General Complaint / Other", departmentKey: "OPERATIONS" },
];

export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);

export function getManagementCc() {
  const raw = process.env.MANAGEMENT_CC_EMAILS || "";
  return raw
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function getPublicCategories() {
  return CATEGORIES.map(({ key, label }) => ({ key, label }));
}

export function resolveRouting(categoryKey) {
  const category = CATEGORIES.find((c) => c.key === categoryKey);
  if (!category) return null;

  const department = DEPARTMENTS[category.departmentKey];
  if (!department) return null;

  const to = department.email.trim().toLowerCase();
  const cc = [...new Set([department.headEmail.trim().toLowerCase(), ...getManagementCc()])]
    .filter((email) => email !== to);

  return {
    category: { key: category.key, label: category.label },
    departmentKey: category.departmentKey,
    departmentName: department.name,
    to,
    cc,
  };
}