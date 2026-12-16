import { describe, it, expect, beforeEach, afterAll } from "vitest";
import request from "supertest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

const PROD_ENV = {
  NODE_ENV: "production",
  SEED_PASSWORD_MANAGEMENT: "MgmtPass#2026!",
  SEED_PASSWORD_MAINTENANCE: "MaintPass#2026!",
  SEED_PASSWORD_HOUSEKEEPING: "HousePass#2026!",
  SEED_PASSWORD_RESERVATIONS: "ReservPass#2026!",
  SEED_PASSWORD_FINANCE: "FinancePass#2026!",
  SEED_PASSWORD_OPERATIONS: "OpsPass#2026!",
  SEED_PASSWORD_SECURITY: "SecPass#2026!",
  SEED_PASSWORD_FACILITIES: "FacPass#2026!",
};

describe("Staff account provisioning & password security", () => {
  beforeEach(async () => {
    await cleanTestDatabase(prisma);
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  it("refuses to run in production without all 8 explicit initial passwords", async () => {
    await expect(
      seedStaffAccounts({
        nodeEnv: "production",
        envMap: { SEED_STAFF_PASSWORD: "SharedOnly#2026!" },
      })
    ).rejects.toThrow(/Missing required initial password/);

    expect(await prisma.staffAccount.count()).toBe(0);
  });

  it("seeds each account with its own configured initial password", async () => {
    const seeded = await seedStaffAccounts({ nodeEnv: "production", envMap: PROD_ENV });
    expect(seeded).toHaveLength(8);

    const mgmtLogin = await request(app).post("/api/v1/auth/login").send({
      email: "management@peniel.example",
      password: PROD_ENV.SEED_PASSWORD_MANAGEMENT,
    });
    expect(mgmtLogin.status).toBe(200);

    const maintLogin = await request(app).post("/api/v1/auth/login").send({
      email: "maintenance@peniel.example",
      password: PROD_ENV.SEED_PASSWORD_MAINTENANCE,
    });
    expect(maintLogin.status).toBe(200);

    // Cross-password does not work
    const wrongCross = await request(app).post("/api/v1/auth/login").send({
      email: "maintenance@peniel.example",
      password: PROD_ENV.SEED_PASSWORD_MANAGEMENT,
    });
    expect(wrongCross.status).toBe(401);
  });

  it("preserves existing passwords and disabled accounts on rerun", async () => {
    await seedStaffAccounts({ nodeEnv: "production", envMap: PROD_ENV });

    // Disable security account and change maintenance password
    await prisma.staffAccount.update({
      where: { email: "security@peniel.example" },
      data: { isActive: false },
    });

    const beforeMaint = await prisma.staffAccount.findUnique({
      where: { email: "maintenance@peniel.example" },
    });

    // Rerun seeder with different passwords in env
    await seedStaffAccounts({
      nodeEnv: "production",
      envMap: {
        ...PROD_ENV,
        SEED_PASSWORD_MAINTENANCE: "DifferentNew#2026!",
      },
    });

    const afterMaint = await prisma.staffAccount.findUnique({
      where: { email: "maintenance@peniel.example" },
    });
    const afterSecurity = await prisma.staffAccount.findUnique({
      where: { email: "security@peniel.example" },
    });

    expect(afterMaint.passwordHash).toBe(beforeMaint.passwordHash);
    expect(afterSecurity.isActive).toBe(false);
  });

  it("supports authenticated password change and rejects invalid/unauthenticated attempts", async () => {
    await seedStaffAccounts({ nodeEnv: "production", envMap: PROD_ENV });

    // Unauthenticated attempt
    const unauth = await request(app).post("/api/v1/auth/change-password").send({
      currentPassword: PROD_ENV.SEED_PASSWORD_FINANCE,
      newPassword: "NewFinance#2026!",
    });
    expect(unauth.status).toBe(401);

    const loginRes = await request(app).post("/api/v1/auth/login").send({
      email: "finance@peniel.example",
      password: PROD_ENV.SEED_PASSWORD_FINANCE,
    });
    const token = loginRes.body.data.token;

    // Incorrect current password
    const wrongCurrent = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${token}`)
      .send({
        currentPassword: "WrongCurrent#2026!",
        newPassword: "NewFinance#2026!",
      });
    expect(wrongCurrent.status).toBe(401);

    // Invalid new password (fails policy)
    const weakNew = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${token}`)
      .send({
        currentPassword: PROD_ENV.SEED_PASSWORD_FINANCE,
        newPassword: "short",
      });
    expect(weakNew.status).toBe(400);

    // Valid password change
    const okChange = await request(app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${token}`)
      .send({
        currentPassword: PROD_ENV.SEED_PASSWORD_FINANCE,
        newPassword: "NewFinance#2026!",
      });
    expect(okChange.status).toBe(200);
    expect(JSON.stringify(okChange.body)).not.toContain("passwordHash");

    // Old password no longer works; new password works
    const oldLogin = await request(app).post("/api/v1/auth/login").send({
      email: "finance@peniel.example",
      password: PROD_ENV.SEED_PASSWORD_FINANCE,
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app).post("/api/v1/auth/login").send({
      email: "finance@peniel.example",
      password: "NewFinance#2026!",
    });
    expect(newLogin.status).toBe(200);
  });
});
