import "dotenv/config";
import bcrypt from "bcryptjs";
import prisma from "../src/db/prisma.js";
import { DEPARTMENTS } from "../src/config/complaint-routing.js";

const DEFAULT_DEV_PASSWORD = process.env.SEED_STAFF_PASSWORD || "PenielStaff2026!";

export async function seedStaffAccounts({ password = DEFAULT_DEV_PASSWORD } = {}) {
  const passwordHash = await bcrypt.hash(password, 10);

  const accounts = [
    {
      email: "management@peniel.example",
      role: "MANAGEMENT",
      departmentKey: null,
      displayName: "Peniel Management",
    },
    ...Object.entries(DEPARTMENTS).map(([key, dept]) => ({
      email: `${key.toLowerCase()}@peniel.example`,
      role: "DEPARTMENT",
      departmentKey: key,
      displayName: `${dept.name} Department`,
    })),
  ];

  for (const acc of accounts) {
    await prisma.staffAccount.upsert({
      where: { email: acc.email },
      update: {
        role: acc.role,
        departmentKey: acc.departmentKey,
        displayName: acc.displayName,
        isActive: true,
      },
      create: {
        ...acc,
        passwordHash,
      },
    });
  }

  return accounts.map(({ email, role, departmentKey, displayName }) => ({
    email,
    role,
    departmentKey,
    displayName,
  }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedStaffAccounts()
    .then((list) => {
      console.log(`Seeded ${list.length} staff accounts.`);
    })
    .finally(() => prisma.$disconnect());
}
