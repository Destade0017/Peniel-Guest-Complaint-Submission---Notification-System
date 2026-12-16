import { describe, it, expect, vi, afterAll } from "vitest";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import {
  APPROVED_TEST_DB_CONFIG,
  assertApprovedConnectionIdentity,
  assertApprovedTestDatabaseUrl,
  cleanTestDatabase,
} from "./helpers/test-db-cleanup.js";

function createMockPrisma(identityRows) {
  const executeRawUnsafe = vi.fn();
  const deleteMany = vi.fn();
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue(identityRows),
    $executeRawUnsafe: executeRawUnsafe,
    auditEvent: { deleteMany },
    feedbackActivity: { deleteMany },
    guestCommunication: { deleteMany },
    notification: { deleteMany },
    feedback: { deleteMany },
    complaintUpdate: { deleteMany },
    complaintStatusHistory: { deleteMany },
    complaintResolution: { deleteMany },
    complaintAssignment: { deleteMany },
    complaint: { deleteMany },
    staffAccount: { deleteMany },
    department: { deleteMany },
  };
  return {
    prismaMock: {
      $transaction: vi.fn(async (cb) => cb(tx)),
    },
    tx,
    executeRawUnsafe,
    deleteMany,
  };
}

describe("Task 5F-B — Test Database Connection Safety Guard", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe("1. URL validation (fail-closed, no credential leakage)", () => {
    it("accepts explicitly approved local loopback URLs for peniel_complaints_test on port 5435", () => {
      expect(
        assertApprovedTestDatabaseUrl(
          "postgresql://aj@localhost:5435/peniel_complaints_test?schema=public"
        )
      ).toBe(true);
      expect(
        assertApprovedTestDatabaseUrl("postgresql://postgres@127.0.0.1:5435/peniel_complaints_test")
      ).toBe(true);
      expect(
        assertApprovedTestDatabaseUrl("postgres://postgres@[::1]:5435/peniel_complaints_test")
      ).toBe(true);
    });

    it("rejects wrong database name, wrong/default port, remote hosts, invalid URLs, and never leaks credentials", () => {
      const secret = "S3cr3tProdPass!";
      const rejectedUrls = [
        `postgresql://produser:${secret}@localhost:5435/peniel_complaints`,
        `postgresql://produser:${secret}@localhost:5432/peniel_complaints_test`,
        `postgresql://produser:${secret}@localhost/peniel_complaints_test`,
        `postgresql://produser:${secret}@dpg-prod.render.com:5435/peniel_complaints_test`,
        `postgresql://produser:${secret}@10.0.0.15:5435/peniel_complaints_test`,
        `mysql://produser:${secret}@localhost:5435/peniel_complaints_test`,
        "not-a-valid-url",
        "",
        null,
      ];

      for (const url of rejectedUrls) {
        let thrown = null;
        try {
          assertApprovedTestDatabaseUrl(url, "TEST_DATABASE_URL");
        } catch (err) {
          thrown = err;
        }
        expect(thrown, `Expected rejection for ${String(url)}`).toBeInstanceOf(Error);
        expect(thrown.message).not.toContain(secret);
        expect(thrown.message).not.toContain("produser");
      }
    });
  });

  describe("2. Live PostgreSQL connection identity validation", () => {
    it("accepts approved local loopback identities (127.0.0.1 and ::1 on port 5435)", () => {
      expect(
        assertApprovedConnectionIdentity({
          db_name: APPROVED_TEST_DB_CONFIG.databaseName,
          server_addr: "127.0.0.1",
          server_port: 5435,
          client_addr: "127.0.0.1",
        })
      ).toBe(true);

      expect(
        assertApprovedConnectionIdentity({
          db_name: APPROVED_TEST_DB_CONFIG.databaseName,
          server_addr: "::1",
          server_port: 5435,
          client_addr: "::1",
        })
      ).toBe(true);
    });

    it("rejects wrong db_name, remote server_addr, wrong port, remote client_addr, or missing metadata without running deletes", async () => {
      const badIdentities = [
        [],
        [null],
        [{ db_name: "peniel_complaints", server_addr: "::1", server_port: 5435, client_addr: "::1" }],
        [
          {
            db_name: "peniel_complaints_test",
            server_addr: "192.168.1.50",
            server_port: 5435,
            client_addr: "::1",
          },
        ],
        [
          {
            db_name: "peniel_complaints_test",
            server_addr: "::1",
            server_port: 5432,
            client_addr: "::1",
          },
        ],
        [
          {
            db_name: "peniel_complaints_test",
            server_addr: "::1",
            server_port: 5435,
            client_addr: "10.20.30.40",
          },
        ],
        [
          {
            db_name: "peniel_complaints_test",
            server_addr: null,
            server_port: 5435,
            client_addr: null,
          },
        ],
      ];

      for (const rows of badIdentities) {
        const { prismaMock, executeRawUnsafe, deleteMany } = createMockPrisma(rows);
        await expect(
          cleanTestDatabase(prismaMock, {
            envMap: {
              NODE_ENV: "test",
              DATABASE_URL: "postgresql://aj@localhost:5435/peniel_complaints_test",
            },
          })
        ).rejects.toThrow(/Refusing test cleanup/i);

        expect(executeRawUnsafe).not.toHaveBeenCalled();
        expect(deleteMany).not.toHaveBeenCalled();
      }
    });
  });

  describe("3. NODE_ENV and TEST_DATABASE_URL override enforcement", () => {
    it("rejects non-test NODE_ENV and unapproved TEST_DATABASE_URL before opening any transaction", async () => {
      const { prismaMock } = createMockPrisma([]);

      for (const nodeEnv of ["development", "production", undefined]) {
        await expect(
          cleanTestDatabase(prismaMock, {
            envMap: {
              NODE_ENV: nodeEnv,
              DATABASE_URL: "postgresql://aj@localhost:5435/peniel_complaints_test",
            },
          })
        ).rejects.toThrow(/NODE_ENV=test/i);
      }

      await expect(
        cleanTestDatabase(prismaMock, {
          envMap: {
            NODE_ENV: "test",
            DATABASE_URL: "postgresql://aj@localhost:5435/peniel_complaints_test",
            TEST_DATABASE_URL: "postgresql://user:pass@remote.db.example:5435/peniel_complaints_test",
          },
        })
      ).rejects.toThrow(/TEST_DATABASE_URL points to unapproved host/i);

      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });
  });

  describe("4. Live local test database cleanup verification", () => {
    it("cleans the approved local peniel_complaints_test database cleanly and keeps M6a audit triggers enabled", async () => {
      await cleanTestDatabase(prisma);
      await seedDepartments();
      expect(await prisma.department.count()).toBeGreaterThan(0);

      await cleanTestDatabase(prisma);
      expect(await prisma.department.count()).toBe(0);

      const triggers = await prisma.$queryRaw`
        SELECT tgname::text AS name, tgenabled::text AS enabled
        FROM pg_trigger
        WHERE tgrelid = '"AuditEvent"'::regclass AND NOT tgisinternal
        ORDER BY tgname
      `;
      expect(triggers).toEqual([
        { name: "AuditEvent_prevent_truncate_trg", enabled: "O" },
        { name: "AuditEvent_prevent_update_delete_trg", enabled: "O" },
      ]);
    });
  });
});
