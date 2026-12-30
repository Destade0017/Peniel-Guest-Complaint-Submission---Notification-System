import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import {
  getStaffComplaintById,
  listStaffComplaints,
} from "../src/services/staff-complaint.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Task 4B-2A — Secure Complaint Read Access & Role-Specific Projections", () => {
  let mgmt;
  let frontDesk;
  let maintAcct;
  let hkAcct;
  let mgmtToken;
  let frontDeskToken;
  let maintToken;
  let hkToken;

  beforeEach(async () => {
    await cleanTestDatabase(prisma);
    await seedDepartments({ extraLegacyKeys: ["MAINTENANCE", "RESERVATIONS", "FINANCE", "FACILITIES"] });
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
    maintAcct = await prisma.staffAccount.findUnique({ where: { email: "maintenance@peniel.example" } });
    hkAcct = await prisma.staffAccount.findUnique({ where: { email: "housekeeping@peniel.example" } });

    mgmtToken = await loginAs("management@peniel.example");
    frontDeskToken = await loginAs("frontdesk@peniel.example");
    maintToken = await loginAs("maintenance@peniel.example");
    hkToken = await loginAs("housekeeping@peniel.example");
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  async function createAssignedComplaintFixture() {
    const submitRes = await request(app).post("/api/v1/complaints").send({
      guestName: "Chidi Okafor",
      roomNumber: "E-204",
      block: "EBENEZER",
      phone: "+2348099988877",
      email: "chidi@example.com",
      category: "MAINTENANCE_FACILITIES",
      subject: "Bathroom sink leak",
      description: "Water is dripping continuously under the bathroom sink.",
    });
    expect(submitRes.status).toBe(201);

    const complaint = await prisma.complaint.findUnique({
      where: { reference: submitRes.body.data.reference },
    });

    // Assign first to HOUSEKEEPING, then reassign to MAINTENANCE (active)
    const firstAssignedAt = new Date(Date.now() - 3600 * 1000);
    const reassignedAt = new Date(Date.now() - 1800 * 1000);

    await prisma.complaint.update({
      where: { id: complaint.id },
      data: {
        status: "IN_PROGRESS",
        departmentKey: "MAINTENANCE",
        awaitingGuestCommunication: true,
        escalationRequestedAt: reassignedAt,
        escalationReason: "VIP guest escalation",
        escalationRequestedByAccountId: frontDesk.id,
      },
    });

    await prisma.complaintAssignment.create({
      data: {
        complaintId: complaint.id,
        fromDepartmentKey: null,
        toDepartmentKey: "HOUSEKEEPING",
        assignedByAccountId: mgmt.id,
        assignedByLabel: mgmt.displayName,
        reason: "Initial triage",
        assignedAt: firstAssignedAt,
        endedAt: reassignedAt,
      },
    });

    await prisma.complaintAssignment.create({
      data: {
        complaintId: complaint.id,
        fromDepartmentKey: "HOUSEKEEPING",
        toDepartmentKey: "MAINTENANCE",
        assignedByAccountId: mgmt.id,
        assignedByLabel: mgmt.displayName,
        reason: "Requires plumbing technician",
        assignedAt: reassignedAt,
        endedAt: null,
      },
    });

    // Create 4 updates: GUEST_VISIBLE, MAINTENANCE INTERNAL, HOUSEKEEPING INTERNAL, MANAGEMENT INTERNAL, FRONT_DESK INTERNAL
    await prisma.complaintUpdate.createMany({
      data: [
        {
          complaintId: complaint.id,
          authorAccountId: frontDesk.id,
          authorRole: "FRONT_DESK",
          authorLabel: frontDesk.displayName,
          visibility: "GUEST_VISIBLE",
          message: "Our technician has been dispatched to your apartment.",
        },
        {
          complaintId: complaint.id,
          authorAccountId: maintAcct.id,
          authorRole: "DEPARTMENT",
          authorLabel: maintAcct.displayName,
          visibility: "INTERNAL",
          message: "Maintenance internal note: need replacement washer.",
        },
        {
          complaintId: complaint.id,
          authorAccountId: hkAcct.id,
          authorRole: "DEPARTMENT",
          authorLabel: hkAcct.displayName,
          visibility: "INTERNAL",
          message: "Housekeeping internal note: floor mopped before reassignment.",
        },
        {
          complaintId: complaint.id,
          authorAccountId: mgmt.id,
          authorRole: "MANAGEMENT",
          authorLabel: mgmt.displayName,
          visibility: "INTERNAL",
          message: "Management internal note: monitor turnaround time.",
        },
        {
          complaintId: complaint.id,
          authorAccountId: frontDesk.id,
          authorRole: "FRONT_DESK",
          authorLabel: frontDesk.displayName,
          visibility: "INTERNAL",
          message: "Front Desk internal note: guest called reception twice.",
        },
      ],
    });

    // Create resolution proposals from HOUSEKEEPING (returned) and MAINTENANCE (pending)
    await prisma.complaintResolution.create({
      data: {
        complaintId: complaint.id,
        summary: "Housekeeping checked sink area.",
        submittedByAccountId: hkAcct.id,
        submittedByLabel: hkAcct.displayName,
        status: "RETURNED",
        reviewedByAccountId: mgmt.id,
        reviewedByLabel: mgmt.displayName,
        reviewNote: "Plumbing repair required.",
        reviewedAt: reassignedAt,
      },
    });

    await prisma.complaintResolution.create({
      data: {
        complaintId: complaint.id,
        summary: "Replaced worn sink washer and tested for leaks.",
        submittedByAccountId: maintAcct.id,
        submittedByLabel: maintAcct.displayName,
        status: "PENDING",
      },
    });

    // Create a GuestCommunication linked to a Notification
    const commNotif = await prisma.notification.create({
      data: {
        complaintId: complaint.id,
        type: "GUEST_CUSTOM_MESSAGE",
        toEmail: "chidi@example.com",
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
        toEmail: "chidi@example.com",
        subject: "Update on your apartment sink",
        bodyText: "Dear Chidi, a plumber is on the way.",
        clientRequestId: crypto.randomUUID(),
        notificationId: commNotif.id,
      },
    });

    return {
      complaintId: complaint.id,
      reference: complaint.reference,
      trackingToken: submitRes.body.data.trackingToken,
    };
  }

  it("allows FRONT_DESK and MANAGEMENT full read access on list and detail, while keeping FRONT_DESK blocked on mutations", async () => {
    const { complaintId } = await createAssignedComplaintFixture();

    for (const token of [frontDeskToken, mgmtToken]) {
      const listRes = await request(app)
        .get("/api/v1/staff/complaints")
        .set("Authorization", `Bearer ${token}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data).toHaveLength(1);
      expect(listRes.body.data[0]).toMatchObject({
        id: complaintId,
        guestName: "Chidi Okafor",
        roomNumber: "E-204",
        block: "EBENEZER",
        phone: "+2348099988877",
        email: "chidi@example.com",
        suggestedDepartmentKey: "FACILITY",
        departmentKey: "MAINTENANCE",
        awaitingGuestCommunication: true,
      });
      expect(listRes.body.data[0].trackingTokenHash).toBeUndefined();

      const detailRes = await request(app)
        .get(`/api/v1/staff/complaints/${complaintId}`)
        .set("Authorization", `Bearer ${token}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.phone).toBe("+2348099988877");
      expect(detailRes.body.data.email).toBe("chidi@example.com");
      expect(detailRes.body.data.block).toBe("EBENEZER");
      expect(detailRes.body.data.escalationRequestedAt).toBeUndefined();
      expect(detailRes.body.data.escalationReason).toBeUndefined();
      expect(detailRes.body.data.escalationRequestedByAccountId).toBeUndefined();
      expect(detailRes.body.data.escalationAcknowledgedAt).toBeUndefined();
      expect(detailRes.body.data.escalationAcknowledgedByAccountId).toBeUndefined();
      expect(listRes.body.data[0].escalationRequestedAt).toBeUndefined();
      expect(listRes.body.data[0].escalationAcknowledgedAt).toBeUndefined();
      expect(detailRes.body.data.updates).toHaveLength(5);
      expect(detailRes.body.data.assignments).toHaveLength(2);
      expect(detailRes.body.data.resolutions).toHaveLength(2);
      expect(detailRes.body.data.communications).toHaveLength(1);
      expect(detailRes.body.data.statusHistory.length).toBeGreaterThanOrEqual(1);
      expect(detailRes.body.data.trackingTokenHash).toBeUndefined();
    }

    // FRONT_DESK must remain blocked (403) on workflow status/assignment mutation routes
    const fdPatch = await request(app)
      .patch(`/api/v1/staff/complaints/${complaintId}/status`)
      .set("Authorization", `Bearer ${frontDeskToken}`)
      .send({ status: "CLOSED" });
    expect(fdPatch.status).toBe(403);

    const fdAssign = await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/assign`)
      .set("Authorization", `Bearer ${frontDeskToken}`)
      .send({ departmentKey: "FACILITY" });
    expect(fdAssign.status).toBe(403);
  });

  it("restricts DEPARTMENT reads to own assigned complaints, strips guest contact info and non-own internal notes, and returns 404 after reassignment", async () => {
    const { complaintId } = await createAssignedComplaintFixture();

    // Former department (HOUSEKEEPING) immediately loses list and detail access (404)
    const hkList = await request(app)
      .get("/api/v1/staff/complaints")
      .set("Authorization", `Bearer ${hkToken}`);
    expect(hkList.status).toBe(200);
    expect(hkList.body.data).toHaveLength(0);

    const hkDetail = await request(app)
      .get(`/api/v1/staff/complaints/${complaintId}`)
      .set("Authorization", `Bearer ${hkToken}`);
    expect(hkDetail.status).toBe(404);

    // Current department (MAINTENANCE) list view omits phone, email, and management metadata
    const maintList = await request(app)
      .get("/api/v1/staff/complaints")
      .set("Authorization", `Bearer ${maintToken}`);
    expect(maintList.status).toBe(200);
    expect(maintList.body.data).toHaveLength(1);
    expect(maintList.body.data[0]).toMatchObject({
      id: complaintId,
      guestName: "Chidi Okafor",
      roomNumber: "E-204",
      block: "EBENEZER",
      departmentKey: "MAINTENANCE",
    });
    expect(maintList.body.data[0].phone).toBeUndefined();
    expect(maintList.body.data[0].email).toBeUndefined();
    expect(maintList.body.data[0].suggestedDepartmentKey).toBeUndefined();
    expect(maintList.body.data[0].awaitingGuestCommunication).toBeUndefined();
    expect(maintList.body.data[0].escalationRequestedAt).toBeUndefined();

    // Current department detail view includes only GUEST_VISIBLE + own-dept INTERNAL updates and own resolutions
    const maintDetail = await request(app)
      .get(`/api/v1/staff/complaints/${complaintId}`)
      .set("Authorization", `Bearer ${maintToken}`);
    expect(maintDetail.status).toBe(200);
    const body = maintDetail.body.data;
    expect(body.guestName).toBe("Chidi Okafor");
    expect(body.roomNumber).toBe("E-204");
    expect(body.block).toBe("EBENEZER");
    expect(body.currentAssignment?.departmentKey).toBe("MAINTENANCE");

    // Sensitive fields strictly absent
    expect(body.phone).toBeUndefined();
    expect(body.email).toBeUndefined();
    expect(body.communications).toBeUndefined();
    expect(body.assignments).toBeUndefined();
    expect(body.statusHistory).toBeUndefined();
    expect(body.rejectionReason).toBeUndefined();
    expect(body.suggestedDepartmentKey).toBeUndefined();
    expect(body.escalationReason).toBeUndefined();
    expect(body.awaitingGuestCommunication).toBeUndefined();
    expect(body.trackingTokenHash).toBeUndefined();

    // Only GUEST_VISIBLE + MAINTENANCE INTERNAL updates are returned (2 of 5)
    expect(body.updates).toHaveLength(2);
    const messages = body.updates.map((u) => u.message);
    expect(messages).toContain("Our technician has been dispatched to your apartment.");
    expect(messages).toContain("Maintenance internal note: need replacement washer.");
    expect(messages).not.toContain("Housekeeping internal note: floor mopped before reassignment.");
    expect(messages).not.toContain("Management internal note: monitor turnaround time.");
    expect(messages).not.toContain("Front Desk internal note: guest called reception twice.");

    // Only MAINTENANCE's own resolution is returned (1 of 2)
    expect(body.resolutions).toHaveLength(1);
    expect(body.resolutions[0].summary).toBe("Replaced worn sink washer and tested for leaks.");

    // POST /updates is retired for DEPARTMENT (403 per COMM-7)
    const deptPostNoteRes = await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/updates`)
      .set("Authorization", `Bearer ${maintToken}`)
      .send({ message: "Replaced worn sink washer and verified zero leaks." });
    expect(deptPostNoteRes.status).toBe(403);

    // POST /updates (GUEST_VISIBLE) for MANAGEMENT returns safe projection without authorAccountId/phone/email
    const mgmtPostUpdateRes = await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/updates`)
      .set("Authorization", `Bearer ${mgmtToken}`)
      .send({
        visibility: "GUEST_VISIBLE",
        message: "Our technician has completed the sink repair.",
      });
    expect(mgmtPostUpdateRes.status).toBe(201);
    expect(mgmtPostUpdateRes.body.data.visibility).toBe("GUEST_VISIBLE");
    expect(mgmtPostUpdateRes.body.data.authorAccountId).toBeUndefined();
    expect(mgmtPostUpdateRes.body.data.phone).toBeUndefined();
    expect(mgmtPostUpdateRes.body.data.email).toBeUndefined();
  });

  it("fails closed for unexpected roles at service level and preserves guest tracking response contract", async () => {
    const { complaintId, reference, trackingToken } = await createAssignedComplaintFixture();

    await expect(listStaffComplaints({ id: "x", role: "GUEST" })).rejects.toMatchObject({
      statusCode: 403,
    });
    await expect(
      getStaffComplaintById({ id: "x", role: "UNKNOWN_ROLE" }, complaintId)
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      listStaffComplaints({
        id: maintAcct.id,
        role: "DEPARTMENT",
        departmentKey: "MAINTENANCE",
        department: { isActive: false },
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    // Guest tracking token response remains unchanged and guest-safe
    const tokenRes = await request(app).get(`/api/v1/tracking/token/${trackingToken}`);
    expect(tokenRes.status).toBe(200);
    expect(Object.keys(tokenRes.body.data).sort()).toEqual([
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
    expect(tokenRes.body.data.updates).toHaveLength(1);
    expect(tokenRes.body.data.updates[0].message).toBe(
      "Our technician has been dispatched to your apartment."
    );

    // Legacy manual lookup still works and returns the exact same guest-safe projection
    const lookupRes = await request(app).post("/api/v1/tracking/lookup").send({
      reference,
      email: "chidi@example.com",
    });
    expect(lookupRes.status).toBe(200);
    expect(lookupRes.body.data).toEqual(tokenRes.body.data);
  });
});
