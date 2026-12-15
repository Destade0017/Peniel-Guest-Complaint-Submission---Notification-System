import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { env } from "../src/config/env.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import {
  getStaffComplaintById,
  listStaffComplaints,
} from "../src/services/staff-complaint.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

const FORBIDDEN_DEPARTMENT_KEYS = [
  "phone",
  "email",
  "trackingTokenHash",
  "trackingTokenExpiresAt",
  "trackingTokenRevokedAt",
  "rejectionReason",
  "rejectedAt",
  "suggestedDepartmentKey",
  "awaitingGuestCommunication",
  "lastGuestCommunicationAt",
  "escalationRequestedAt",
  "escalationReason",
  "escalationRequestedByAccountId",
  "escalationAcknowledgedAt",
  "escalationAcknowledgedByAccountId",
  "communications",
  "statusHistory",
  "assignments",
];

function collectAllKeys(value, acc = new Set()) {
  if (Array.isArray(value)) {
    for (const item of value) collectAllKeys(item, acc);
    return acc;
  }
  if (value && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      acc.add(key);
      collectAllKeys(nested, acc);
    }
  }
  return acc;
}

function assertNoForbiddenDepartmentFields(payload, forbiddenSubstrings = []) {
  const keys = collectAllKeys(payload);
  for (const forbiddenKey of FORBIDDEN_DEPARTMENT_KEYS) {
    expect(keys.has(forbiddenKey), `Unexpected forbidden key "${forbiddenKey}"`).toBe(false);
  }
  const serialized = JSON.stringify(payload);
  for (const secret of forbiddenSubstrings) {
    expect(serialized, `Unexpected leaked value "${secret}"`).not.toContain(secret);
  }
}

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Task 4B-2B — Comprehensive Complaint Read-Access Security Tests", () => {
  let mgmt;
  let frontDesk;
  let maintAcct;
  let hkAcct;
  let secAcct;
  let mgmtToken;
  let frontDeskToken;
  let maintToken;
  let hkToken;
  let secToken;

  beforeEach(async () => {
    await cleanTestDatabase(prisma);
    await seedDepartments({
      extraLegacyKeys: ["MAINTENANCE", "RESERVATIONS", "FINANCE", "FACILITIES"],
    });
    await seedStaffAccounts({ password: "TestPassword123!" });

    const passwordHash = await bcrypt.hash("TestPassword123!", 10);
    frontDesk = await prisma.staffAccount.create({
      data: {
        email: "frontdesk@peniel.example",
        passwordHash,
        role: "FRONT_DESK",
        departmentKey: null,
        displayName: "Front Desk",
        isActive: true,
      },
    });

    mgmt = await prisma.staffAccount.findUnique({ where: { email: "management@peniel.example" } });
    maintAcct = await prisma.staffAccount.findUnique({
      where: { email: "maintenance@peniel.example" },
    });
    hkAcct = await prisma.staffAccount.findUnique({
      where: { email: "housekeeping@peniel.example" },
    });
    secAcct = await prisma.staffAccount.findUnique({
      where: { email: "security@peniel.example" },
    });

    mgmtToken = await loginAs("management@peniel.example");
    frontDeskToken = await loginAs("frontdesk@peniel.example");
    maintToken = await loginAs("maintenance@peniel.example");
    hkToken = await loginAs("housekeeping@peniel.example");
    secToken = await loginAs("security@peniel.example");
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  async function createRichComplaintFixture({
    guestName = "Chidi Okafor",
    roomNumber = "E-204",
    block = "EBENEZER",
    phone = "+2348099988877",
    email = "chidi@example.com",
    currentDepartmentKey = "MAINTENANCE",
    previousDepartmentKey = "HOUSEKEEPING",
    status = "IN_PROGRESS",
  } = {}) {
    const submitRes = await request(app).post("/api/v1/complaints").send({
      guestName,
      roomNumber,
      block,
      phone,
      email,
      category: "MAINTENANCE_FACILITIES",
      subject: "Bathroom sink leak",
      description: "Water is dripping continuously under the bathroom sink.",
    });
    expect(submitRes.status).toBe(201);

    const complaint = await prisma.complaint.findUnique({
      where: { reference: submitRes.body.data.reference },
    });

    const t1 = new Date(Date.now() - 3600 * 1000);
    const t2 = new Date(Date.now() - 1800 * 1000);

    await prisma.complaint.update({
      where: { id: complaint.id },
      data: {
        status,
        departmentKey: currentDepartmentKey,
        rejectionReason: "Internal rejection reason sentinel",
        rejectedAt: null,
        awaitingGuestCommunication: true,
        lastGuestCommunicationAt: t2,
        escalationRequestedAt: t2,
        escalationReason: "Internal escalation reason sentinel",
        escalationRequestedByAccountId: frontDesk.id,
        escalationAcknowledgedAt: null,
      },
    });

    if (previousDepartmentKey) {
      await prisma.complaintAssignment.create({
        data: {
          complaintId: complaint.id,
          fromDepartmentKey: null,
          toDepartmentKey: previousDepartmentKey,
          assignedByAccountId: mgmt.id,
          assignedByLabel: mgmt.displayName,
          reason: "Initial triage reason sentinel",
          assignedAt: t1,
          endedAt: t2,
        },
      });
    }

    if (currentDepartmentKey) {
      await prisma.complaintAssignment.create({
        data: {
          complaintId: complaint.id,
          fromDepartmentKey: previousDepartmentKey,
          toDepartmentKey: currentDepartmentKey,
          assignedByAccountId: mgmt.id,
          assignedByLabel: mgmt.displayName,
          reason: "Reassignment reason sentinel",
          assignedAt: t2,
          endedAt: null,
        },
      });
    }

    // All 6 controlled update variants
    await prisma.complaintUpdate.createMany({
      data: [
        {
          complaintId: complaint.id,
          authorAccountId: frontDesk.id,
          authorRole: "FRONT_DESK",
          authorLabel: frontDesk.displayName,
          visibility: "GUEST_VISIBLE",
          message: "PUBLIC_UPDATE: Technician dispatched to apartment.",
        },
        {
          complaintId: complaint.id,
          authorAccountId: maintAcct.id,
          authorRole: "DEPARTMENT",
          authorLabel: maintAcct.displayName,
          visibility: "INTERNAL",
          message: "MAINT_INTERNAL: Replacing under-sink compression washer.",
        },
        {
          complaintId: complaint.id,
          authorAccountId: hkAcct.id,
          authorRole: "DEPARTMENT",
          authorLabel: hkAcct.displayName,
          visibility: "INTERNAL",
          message: "PREV_DEPT_HK_INTERNAL: Mopped bathroom before reassignment.",
        },
        {
          complaintId: complaint.id,
          authorAccountId: secAcct.id,
          authorRole: "DEPARTMENT",
          authorLabel: secAcct.displayName,
          visibility: "INTERNAL",
          message: "OTHER_DEPT_SEC_INTERNAL: Logged corridor inspection.",
        },
        {
          complaintId: complaint.id,
          authorAccountId: mgmt.id,
          authorRole: "MANAGEMENT",
          authorLabel: mgmt.displayName,
          visibility: "INTERNAL",
          message: "MGMT_INTERNAL: Escalate if unresolved in 2 hours.",
        },
        {
          complaintId: complaint.id,
          authorAccountId: frontDesk.id,
          authorRole: "FRONT_DESK",
          authorLabel: frontDesk.displayName,
          visibility: "INTERNAL",
          message: "FD_INTERNAL: Guest followed up at reception desk.",
        },
      ],
    });

    await prisma.complaintResolution.create({
      data: {
        complaintId: complaint.id,
        summary: "HK_RESOLUTION: Checked bathroom tiles.",
        submittedByAccountId: hkAcct.id,
        submittedByLabel: hkAcct.displayName,
        status: "RETURNED",
        reviewedByAccountId: mgmt.id,
        reviewedByLabel: mgmt.displayName,
        reviewNote: "HK_RETURN_NOTE: Plumbing repair still required.",
        reviewedAt: t2,
      },
    });

    await prisma.complaintResolution.create({
      data: {
        complaintId: complaint.id,
        summary: "MAINT_RESOLUTION: Replaced sink washer and verified no leaks.",
        submittedByAccountId: maintAcct.id,
        submittedByLabel: maintAcct.displayName,
        status: "PENDING",
      },
    });

    const commNotif = await prisma.notification.create({
      data: {
        complaintId: complaint.id,
        type: "GUEST_CUSTOM_MESSAGE",
        toEmail: email,
        ccEmails: [],
        status: "SENT",
      },
    });

    await prisma.guestCommunication.create({
      data: {
        complaintId: complaint.id,
        sentByAccountId: frontDesk.id,
        sentByRole: "FRONT_DESK",
        sentByLabel: frontDesk.displayName,
        toEmail: email,
        subject: "GUEST_COMM_SUBJECT: Update on your sink",
        bodyText: "GUEST_COMM_BODY: Dear Chidi, a plumber is on the way.",
        clientRequestId: crypto.randomUUID(),
        notificationId: commNotif.id,
      },
    });

    return {
      complaintId: complaint.id,
      reference: complaint.reference,
      trackingToken: submitRes.body.data.trackingToken,
      trackingTokenHash: complaint.trackingTokenHash,
      phone,
      email,
    };
  }

  describe("Role-based read access & parity (MANAGEMENT, FRONT_DESK, DEPARTMENT)", () => {
    it("gives MANAGEMENT and FRONT_DESK identical full read projections across all departments while keeping FRONT_DESK blocked from mutations", async () => {
      const c1 = await createRichComplaintFixture({
        currentDepartmentKey: "MAINTENANCE",
        previousDepartmentKey: "HOUSEKEEPING",
      });
      const c2 = await createRichComplaintFixture({
        guestName: "Bola Adeyemi",
        roomNumber: "B-101",
        block: "BETHANY",
        phone: "+2348011122233",
        email: "bola@example.com",
        currentDepartmentKey: "SECURITY",
        previousDepartmentKey: null,
      });

      const mgmtList = await request(app)
        .get("/api/v1/staff/complaints")
        .set("Authorization", `Bearer ${mgmtToken}`);
      const fdList = await request(app)
        .get("/api/v1/staff/complaints")
        .set("Authorization", `Bearer ${frontDeskToken}`);

      expect(mgmtList.status).toBe(200);
      expect(fdList.status).toBe(200);
      expect(mgmtList.body.data).toHaveLength(2);
      expect(fdList.body.data).toEqual(mgmtList.body.data);

      for (const id of [c1.complaintId, c2.complaintId]) {
        const mgmtDetail = await request(app)
          .get(`/api/v1/staff/complaints/${id}`)
          .set("Authorization", `Bearer ${mgmtToken}`);
        const fdDetail = await request(app)
          .get(`/api/v1/staff/complaints/${id}`)
          .set("Authorization", `Bearer ${frontDeskToken}`);

        expect(mgmtDetail.status).toBe(200);
        expect(fdDetail.status).toBe(200);
        expect(fdDetail.body.data).toEqual(mgmtDetail.body.data);
        expect(mgmtDetail.body.data.updates).toHaveLength(6);
        expect(mgmtDetail.body.data.resolutions).toHaveLength(2);
        expect(mgmtDetail.body.data.communications).toHaveLength(1);
        expect(mgmtDetail.body.data.statusHistory.length).toBeGreaterThanOrEqual(1);
        expect(mgmtDetail.body.data.trackingTokenHash).toBeUndefined();
      }

      // FRONT_DESK remains blocked on mutation endpoints
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/complaints/${c1.complaintId}/status`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
            .send({ status: "RESOLVED", resolutionSummary: "Front desk attempt" })
        ).status
      ).toBe(403);

      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c1.complaintId}/updates`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
            .send({ message: "Front desk update attempt" })
        ).status
      ).toBe(403);
    });

    it("rejects unauthenticated, tampered JWT, inactive staff account, and inactive department requests", async () => {
      const { complaintId } = await createRichComplaintFixture();

      // Unauthenticated
      expect((await request(app).get("/api/v1/staff/complaints")).status).toBe(401);
      expect((await request(app).get(`/api/v1/staff/complaints/${complaintId}`)).status).toBe(401);

      // Tampered JWT
      const forgedToken = jwt.sign(
        { sub: mgmt.id, role: "MANAGEMENT" },
        "wrong-secret-key-not-valid"
      );
      expect(
        (
          await request(app)
            .get("/api/v1/staff/complaints")
            .set("Authorization", `Bearer ${forgedToken}`)
        ).status
      ).toBe(401);

      // Deactivated staff account with previously valid JWT
      await prisma.staffAccount.update({
        where: { id: frontDesk.id },
        data: { isActive: false },
      });
      expect(
        (
          await request(app)
            .get("/api/v1/staff/complaints")
            .set("Authorization", `Bearer ${frontDeskToken}`)
        ).status
      ).toBe(401);
      expect(
        (
          await request(app)
            .get(`/api/v1/staff/complaints/${complaintId}`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
        ).status
      ).toBe(401);

      // Deactivated department with previously valid DEPARTMENT JWT
      await prisma.department.update({
        where: { key: "MAINTENANCE" },
        data: { isActive: false },
      });
      expect(
        (
          await request(app)
            .get("/api/v1/staff/complaints")
            .set("Authorization", `Bearer ${maintToken}`)
        ).status
      ).toBe(401);
      expect(
        (
          await request(app)
            .get(`/api/v1/staff/complaints/${complaintId}`)
            .set("Authorization", `Bearer ${maintToken}`)
        ).status
      ).toBe(401);
    });
  });

  describe("Guest data protection, internal-note isolation & alternative endpoints for DEPARTMENT", () => {
    it("strips all forbidden fields and isolates updates/resolutions across GET list, GET detail, PATCH status, and POST updates", async () => {
      const fixture = await createRichComplaintFixture();

      const forbiddenStrings = [
        fixture.phone,
        fixture.email,
        fixture.trackingToken,
        fixture.trackingTokenHash,
        "Internal rejection reason sentinel",
        "Internal escalation reason sentinel",
        "Initial triage reason sentinel",
        "Reassignment reason sentinel",
        "PREV_DEPT_HK_INTERNAL",
        "OTHER_DEPT_SEC_INTERNAL",
        "MGMT_INTERNAL",
        "FD_INTERNAL",
        "HK_RESOLUTION",
        "HK_RETURN_NOTE",
        "GUEST_COMM_SUBJECT",
        "GUEST_COMM_BODY",
      ];

      // 1. GET /api/v1/staff/complaints
      const listRes = await request(app)
        .get("/api/v1/staff/complaints")
        .set("Authorization", `Bearer ${maintToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data).toHaveLength(1);
      assertNoForbiddenDepartmentFields(listRes.body.data, forbiddenStrings);
      expect(listRes.body.data[0]).toMatchObject({
        id: fixture.complaintId,
        reference: fixture.reference,
        guestName: "Chidi Okafor",
        roomNumber: "E-204",
        block: "EBENEZER",
        departmentKey: "MAINTENANCE",
        status: "IN_PROGRESS",
      });

      // 2. GET /api/v1/staff/complaints/:id
      const detailRes = await request(app)
        .get(`/api/v1/staff/complaints/${fixture.complaintId}`)
        .set("Authorization", `Bearer ${maintToken}`);
      expect(detailRes.status).toBe(200);
      assertNoForbiddenDepartmentFields(detailRes.body.data, forbiddenStrings);

      const detail = detailRes.body.data;
      expect(detail).toMatchObject({
        id: fixture.complaintId,
        reference: fixture.reference,
        guestName: "Chidi Okafor",
        roomNumber: "E-204",
        block: "EBENEZER",
        category: "MAINTENANCE_FACILITIES",
        departmentKey: "MAINTENANCE",
        subject: "Bathroom sink leak",
        description: "Water is dripping continuously under the bathroom sink.",
        status: "IN_PROGRESS",
      });
      expect(detail.currentAssignment?.departmentKey).toBe("MAINTENANCE");
      expect(detail.updates).toHaveLength(2);
      expect(detail.updates.map((u) => u.message).sort()).toEqual([
        "MAINT_INTERNAL: Replacing under-sink compression washer.",
        "PUBLIC_UPDATE: Technician dispatched to apartment.",
      ]);
      expect(detail.resolutions).toHaveLength(1);
      expect(detail.resolutions[0].summary).toBe(
        "MAINT_RESOLUTION: Replaced sink washer and verified no leaks."
      );

      // 3. POST /api/v1/staff/complaints/:id/updates
      const postUpdateRes = await request(app)
        .post(`/api/v1/staff/complaints/${fixture.complaintId}/updates`)
        .set("Authorization", `Bearer ${maintToken}`)
        .send({ message: "MAINT_PROGRESS: Testing hot and cold water pressure now." });
      expect(postUpdateRes.status).toBe(201);
      assertNoForbiddenDepartmentFields(postUpdateRes.body.data, forbiddenStrings);
      expect(postUpdateRes.body.data.message).toBe(
        "MAINT_PROGRESS: Testing hot and cold water pressure now."
      );

      // 4. PATCH /api/v1/staff/complaints/:id/status
      const patchRes = await request(app)
        .patch(`/api/v1/staff/complaints/${fixture.complaintId}/status`)
        .set("Authorization", `Bearer ${maintToken}`)
        .send({
          status: "RESOLVED",
          resolutionSummary: "Sink washer replaced and verified leak-free.",
        });
      expect(patchRes.status).toBe(200);
      assertNoForbiddenDepartmentFields(patchRes.body.data, forbiddenStrings);
      expect(patchRes.body.data.status).toBe("RESOLVED");
      expect(patchRes.body.data.block).toBe("EBENEZER");
    });
  });

  describe("Guest tracking isolation (token & legacy manual lookup)", () => {
    it("excludes all staff-only fields, internal updates, PII, and histories from both tracking endpoints", async () => {
      const fixture = await createRichComplaintFixture();

      const tokenRes = await request(app).get(`/api/v1/tracking/token/${fixture.trackingToken}`);
      expect(tokenRes.status).toBe(200);

      const lookupRes = await request(app).post("/api/v1/tracking/lookup").send({
        reference: fixture.reference,
        email: fixture.email,
      });
      expect(lookupRes.status).toBe(200);
      expect(lookupRes.body.data).toEqual(tokenRes.body.data);

      const guestData = tokenRes.body.data;
      expect(Object.keys(guestData).sort()).toEqual([
        "category",
        "categoryLabel",
        "closedAt",
        "createdAt",
        "reference",
        "resolutionSummary",
        "resolvedAt",
        "status",
        "subject",
        "updates",
      ]);

      expect(guestData.updates).toHaveLength(1);
      expect(Object.keys(guestData.updates[0]).sort()).toEqual([
        "authorLabel",
        "createdAt",
        "id",
        "message",
      ]);

      const serialized = JSON.stringify(guestData);
      for (const secret of [
        fixture.phone,
        fixture.email,
        "Chidi Okafor",
        "E-204",
        "EBENEZER",
        fixture.trackingToken,
        fixture.trackingTokenHash,
        mgmt.id,
        frontDesk.id,
        maintAcct.id,
        hkAcct.id,
        "departmentKey",
        "HOUSEKEEPING",
        "FACILITY",
        "MAINT_INTERNAL",
        "PREV_DEPT_HK_INTERNAL",
        "OTHER_DEPT_SEC_INTERNAL",
        "MGMT_INTERNAL",
        "FD_INTERNAL",
        "HK_RESOLUTION",
        "MAINT_RESOLUTION",
        "GUEST_COMM_SUBJECT",
        "GUEST_COMM_BODY",
        "Internal rejection reason sentinel",
        "Internal escalation reason sentinel",
      ]) {
        expect(serialized, `Guest tracking leaked "${secret}"`).not.toContain(secret);
      }
    });
  });

  describe("Access control, IDOR, query-param override & invariant-before-auth protection", () => {
    it("returns identical 404 for out-of-scope, reassigned, unassigned, nonexistent, and inconsistent out-of-scope complaints", async () => {
      const reassignedFixture = await createRichComplaintFixture({
        currentDepartmentKey: "MAINTENANCE",
        previousDepartmentKey: "HOUSEKEEPING",
      });

      // Unassigned SUBMITTED complaint
      const unassignedRes = await request(app).post("/api/v1/complaints").send({
        guestName: "Tunde Bakare",
        roomNumber: "A-101",
        block: "ELIM",
        phone: "+2348055566677",
        email: "tunde@example.com",
        category: "SECURITY_SAFETY",
        subject: "Gate intercom silent",
        description: "The gate intercom in apartment A-101 does not ring.",
      });
      const unassigned = await prisma.complaint.findUnique({
        where: { reference: unassignedRes.body.data.reference },
      });

      // Inconsistent v2 complaint assigned to MAINTENANCE (ASSIGNED with 0 assignments -> 409 for in-scope/mgmt)
      const inconsistent = await prisma.complaint.create({
        data: {
          reference: `PEN-20261215-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
          trackingTokenHash: crypto.randomBytes(32).toString("hex"),
          guestName: "Inconsistent Guest",
          roomNumber: "C-12",
          block: "ELIM",
          phone: "+2348044455566",
          email: "inconsistent@example.com",
          category: "MAINTENANCE_FACILITIES",
          departmentKey: "MAINTENANCE",
          subject: "Inconsistent state fixture",
          description: "ASSIGNED complaint without active assignment row.",
          status: "ASSIGNED",
        },
      });

      // Confirm MANAGEMENT sees 409 on the inconsistent complaint
      expect(
        (
          await request(app)
            .get(`/api/v1/staff/complaints/${inconsistent.id}`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(409);

      // Nonexistent complaint -> 404
      const nonexistentRes = await request(app)
        .get(`/api/v1/staff/complaints/${crypto.randomUUID()}`)
        .set("Authorization", `Bearer ${hkToken}`);
      expect(nonexistentRes.status).toBe(404);

      // Previously assigned (now reassigned to MAINTENANCE) -> identical 404
      const reassignedRes = await request(app)
        .get(`/api/v1/staff/complaints/${reassignedFixture.complaintId}`)
        .set("Authorization", `Bearer ${hkToken}`);
      expect(reassignedRes.status).toBe(404);
      expect(reassignedRes.body).toEqual(nonexistentRes.body);

      // Another department (SECURITY) requesting MAINTENANCE complaint -> identical 404
      const otherDeptRes = await request(app)
        .get(`/api/v1/staff/complaints/${reassignedFixture.complaintId}`)
        .set("Authorization", `Bearer ${secToken}`);
      expect(otherDeptRes.status).toBe(404);
      expect(otherDeptRes.body).toEqual(nonexistentRes.body);

      // Unassigned SUBMITTED complaint -> identical 404
      const unassignedDeptRes = await request(app)
        .get(`/api/v1/staff/complaints/${unassigned.id}`)
        .set("Authorization", `Bearer ${secToken}`);
      expect(unassignedDeptRes.status).toBe(404);
      expect(unassignedDeptRes.body).toEqual(nonexistentRes.body);

      // Out-of-scope inconsistent complaint -> identical 404 (NOT 409, NOT 403)
      const inconsistentOutOfScopeRes = await request(app)
        .get(`/api/v1/staff/complaints/${inconsistent.id}`)
        .set("Authorization", `Bearer ${hkToken}`);
      expect(inconsistentOutOfScopeRes.status).toBe(404);
      expect(inconsistentOutOfScopeRes.body).toEqual(nonexistentRes.body);
    });

    it("prevents DEPARTMENT users from overriding list scope via query parameters and fails closed for unexpected roles", async () => {
      await createRichComplaintFixture({
        currentDepartmentKey: "MAINTENANCE",
        previousDepartmentKey: "HOUSEKEEPING",
      });

      // Attempt to override departmentKey via query string
      const overrideAttempt1 = await request(app)
        .get("/api/v1/staff/complaints?departmentKey=MAINTENANCE")
        .set("Authorization", `Bearer ${hkToken}`);
      expect(overrideAttempt1.status).toBe(200);
      expect(overrideAttempt1.body.data).toHaveLength(0);

      const overrideAttempt2 = await request(app)
        .get("/api/v1/staff/complaints?departmentKey=MAINTENANCE&status=IN_PROGRESS")
        .set("Authorization", `Bearer ${secToken}`);
      expect(overrideAttempt2.status).toBe(200);
      expect(overrideAttempt2.body.data).toHaveLength(0);

      // Unexpected / invalid roles fail closed at service layer
      for (const badUser of [
        null,
        { id: "u1", role: "GUEST" },
        { id: "u2", role: "ADMIN" },
        { id: "u3", role: "DEPARTMENT", departmentKey: null },
        { id: "u4", role: "DEPARTMENT", departmentKey: "MAINTENANCE", department: { isActive: false } },
      ]) {
        await expect(listStaffComplaints(badUser)).rejects.toMatchObject({ statusCode: 403 });
        await expect(
          getStaffComplaintById(badUser, crypto.randomUUID())
        ).rejects.toMatchObject({ statusCode: 403 });
      }
    });
  });
});
