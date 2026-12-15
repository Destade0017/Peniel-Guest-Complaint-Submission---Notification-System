import "dotenv/config";
import { pathToFileURL } from "node:url";
import prisma from "../src/db/prisma.js";

/**
 * 11 canonical organisational departments (v2 baseline).
 * FRONT_DESK is organisational only (isAssignable = false, approved Q-2).
 */
export const CANONICAL_DEPARTMENTS = Object.freeze([
  Object.freeze({ key: "PPCM", name: "PPCM", isActive: true, isAssignable: true, isLegacy: false, sortOrder: 10 }),
  Object.freeze({ key: "OPERATIONS", name: "Operations", isActive: true, isAssignable: true, isLegacy: false, sortOrder: 20 }),
  Object.freeze({ key: "IT", name: "IT", isActive: true, isAssignable: true, isLegacy: false, sortOrder: 30 }),
  Object.freeze({ key: "SECURITY", name: "Security", isActive: true, isAssignable: true, isLegacy: false, sortOrder: 40 }),
  Object.freeze({ key: "ACCOUNTS", name: "Accounts", isActive: true, isAssignable: true, isLegacy: false, sortOrder: 50 }),
  Object.freeze({ key: "AUDIT", name: "Audit", isActive: true, isAssignable: true, isLegacy: false, sortOrder: 60 }),
  Object.freeze({ key: "FOOD_AND_BEVERAGE", name: "Food and Beverage", isActive: true, isAssignable: true, isLegacy: false, sortOrder: 70 }),
  Object.freeze({ key: "LAUNDRY", name: "Laundry", isActive: true, isAssignable: true, isLegacy: false, sortOrder: 80 }),
  Object.freeze({ key: "HOUSEKEEPING", name: "Housekeeping", isActive: true, isAssignable: true, isLegacy: false, sortOrder: 90 }),
  Object.freeze({ key: "FACILITY", name: "Facility", isActive: true, isAssignable: true, isLegacy: false, sortOrder: 100 }),
  Object.freeze({ key: "FRONT_DESK", name: "Front Desk", isActive: true, isAssignable: false, isLegacy: false, sortOrder: 110 }),
]);

export const CANONICAL_DEPARTMENT_KEYS = new Set(CANONICAL_DEPARTMENTS.map((d) => d.key));

function formatLegacyDisplayName(key) {
  const words = String(key)
    .trim()
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase());
  return `${words.join(" ")} (Legacy)`;
}

/**
 * M3: Canonical-first, idempotent Department seeder.
 * 1. Seed the 11 canonical organisational departments first (update: {}).
 * 2. Collect distinct keys from Complaint.departmentKey, Complaint.suggestedDepartmentKey,
 *    and StaffAccount.departmentKey (plus optional extraLegacyKeys for test fixtures).
 * 3. Exclude keys already represented by canonical departments.
 * 4. Seed remaining keys as legacy, active (so legacy staff logins still work until retired),
 *    and non-assignable (update: {} so manual config is never overwritten on rerun).
 */
export async function seedDepartments({ db = prisma, extraLegacyKeys = [] } = {}) {
  for (const dept of CANONICAL_DEPARTMENTS) {
    await db.department.upsert({
      where: { key: dept.key },
      update: {},
      create: {
        key: dept.key,
        name: dept.name,
        isActive: dept.isActive,
        isAssignable: dept.isAssignable,
        isLegacy: dept.isLegacy,
        sortOrder: dept.sortOrder,
      },
    });
  }

  const [complaintDepts, complaintSuggestedDepts, staffDepts] = await Promise.all([
    db.complaint.findMany({
      where: { departmentKey: { not: null } },
      select: { departmentKey: true },
      distinct: ["departmentKey"],
    }),
    db.complaint.findMany({
      where: { suggestedDepartmentKey: { not: null } },
      select: { suggestedDepartmentKey: true },
      distinct: ["suggestedDepartmentKey"],
    }),
    db.staffAccount.findMany({
      where: { departmentKey: { not: null } },
      select: { departmentKey: true },
      distinct: ["departmentKey"],
    }),
  ]);

  const discoveredKeys = new Set();
  for (const row of complaintDepts) {
    if (row.departmentKey) discoveredKeys.add(row.departmentKey);
  }
  for (const row of complaintSuggestedDepts) {
    if (row.suggestedDepartmentKey) discoveredKeys.add(row.suggestedDepartmentKey);
  }
  for (const row of staffDepts) {
    if (row.departmentKey) discoveredKeys.add(row.departmentKey);
  }
  for (const key of extraLegacyKeys) {
    if (key) discoveredKeys.add(String(key));
  }

  const legacyKeys = [...discoveredKeys]
    .filter((key) => !CANONICAL_DEPARTMENT_KEYS.has(key))
    .sort();

  for (let i = 0; i < legacyKeys.length; i += 1) {
    const key = legacyKeys[i];
    await db.department.upsert({
      where: { key },
      update: {},
      create: {
        key,
        name: formatLegacyDisplayName(key),
        isActive: true,
        isAssignable: false,
        isLegacy: true,
        sortOrder: 900 + i,
      },
    });
  }

  return {
    canonicalCount: CANONICAL_DEPARTMENTS.length,
    legacyKeys,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedDepartments()
    .then((result) => {
      console.log(
        `M3 Department seed complete: ${result.canonicalCount} canonical, ${result.legacyKeys.length} legacy (${result.legacyKeys.join(", ") || "none"}).`
      );
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
