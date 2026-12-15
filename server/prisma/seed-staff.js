import "dotenv/config";
import { pathToFileURL } from "node:url";
import bcrypt from "bcryptjs";
import prisma from "../src/db/prisma.js";
import { DEPARTMENTS } from "../src/config/complaint-routing.js";
import { validatePasswordPolicy } from "../src/utils/password-policy.js";
import { seedDepartments } from "./seed-departments.js";

const ACCOUNT_DEFINITIONS = [
  {
    key: "MANAGEMENT",
    envVar: "SEED_PASSWORD_MANAGEMENT",
    email: "management@peniel.example",
    role: "MANAGEMENT",
    departmentKey: null,
    displayName: "Peniel Management",
  },
  ...Object.entries(DEPARTMENTS).map(([key, dept]) => ({
    key,
    envVar: `SEED_PASSWORD_${key}`,
    email: `${key.toLowerCase()}@peniel.example`,
    role: "DEPARTMENT",
    departmentKey: key,
    displayName: `${dept.name} Department`,
  })),
];

export async function seedStaffAccounts({
  envMap = process.env,
  nodeEnv = envMap.NODE_ENV || "development",
  password,
} = {}) {
  const isProduction = nodeEnv === "production";
  const sharedDevPassword = password || envMap.SEED_STAFF_PASSWORD || (!isProduction ? "PenielStaff2026!" : "");

  const resolvedAccounts = ACCOUNT_DEFINITIONS.map((def) => {
    const rawPassword = envMap[def.envVar] || (!isProduction ? sharedDevPassword : "");

    if (!rawPassword) {
      throw new Error(
        `Missing required initial password for ${def.key} (${def.envVar}) in ${nodeEnv} environment.`
      );
    }

    const policy = validatePasswordPolicy(rawPassword);
    if (!policy.valid) {
      throw new Error(`Invalid initial password for ${def.key} (${def.envVar}): ${policy.message}`);
    }

    return {
      ...def,
      rawPassword,
    };
  });

  await seedDepartments({ extraLegacyKeys: Object.keys(DEPARTMENTS) });

  for (const acc of resolvedAccounts) {
    const passwordHash = await bcrypt.hash(acc.rawPassword, 10);

    // Idempotent upsert: never overwrite existing passwordHash, isActive, or account settings on rerun
    await prisma.staffAccount.upsert({
      where: { email: acc.email },
      update: {},
      create: {
        email: acc.email,
        passwordHash,
        role: acc.role,
        departmentKey: acc.departmentKey,
        displayName: acc.displayName,
        isActive: true,
      },
    });
  }

  return resolvedAccounts.map(({ email, role, departmentKey, displayName }) => ({
    email,
    role,
    departmentKey,
    displayName,
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedStaffAccounts()
    .then((list) => {
      console.log(`Seeded ${list.length} staff accounts.`);
    })
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
