import { describe, it, expect, beforeEach, afterAll } from "vitest";
import bcrypt from "bcryptjs";
import request from "supertest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

describe("Staff auth, RBAC, status workflow, updates, and guest tracking", () => {
  beforeEach(async () => {
    await cleanTestDatabase(prisma);
    await seedDepartments({
      extraLegacyKeys: ["MAINTENANCE", "RESERVATIONS", "FINANCE", "FACILITIES"],
    });
    await seedStaffAccounts({ password: "TestPassword123!" });
    await prisma.staffAccount.create({
      data: {
        email: "facility@peniel.example",
        passwordHash: await bcrypt.hash("TestPassword123!", 10),
        role: "DEPARTMENT",
        departmentKey: "FACILITY",
        displayName: "Facility Department",
        isActive: true,
      },
    });
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  async function loginAs(email) {
    const res = await request(app).post("/api/v1/auth/login").send({
      email,
      password: "TestPassword123!",
    });
    expect(res.status).toBe(200);
    return res.body.data.token;
  }

  async function submitSample(
    category = "MAINTENANCE_FACILITIES",
    assignedDepartmentKey = "MAINTENANCE"
  ) {
    const res = await request(app).post("/api/v1/complaints").send({
      guestName: "Adaeze Nwosu",
      roomNumber: "B-10",
      block: "ELIM",
      phone: "+2348012345678",
      email: "adaeze@example.com",
      category,
      subject: "Water heater not heating",
      description: "The water heater in the master bathroom is not warming up.",
    });
    expect(res.status).toBe(201);
    if (assignedDepartmentKey) {
      // Simulate assigned legacy complaint for legacy v1 status-workflow test coverage
      await prisma.complaint.update({
        where: { reference: res.body.data.reference },
        data: { departmentKey: assignedDepartmentKey },
      });
    }
    return res.body.data;
  }

  it("rejects unauthenticated staff requests and invalid login credentials", async () => {
    const unauth = await request(app).get("/api/v1/staff/complaints");
    expect(unauth.status).toBe(401);

    const badLogin = await request(app).post("/api/v1/auth/login").send({
      email: "maintenance@peniel.example",
      password: "WrongPassword!",
    });
    expect(badLogin.status).toBe(401);
  });

  it("enforces department isolation: Maintenance sees Maintenance only, Management sees all", async () => {
    await submitSample("MAINTENANCE_FACILITIES", "MAINTENANCE");
    await submitSample("ROOM_CLEANLINESS_HOUSEKEEPING", "HOUSEKEEPING");

    const maintToken = await loginAs("maintenance@peniel.example");
    const hkToken = await loginAs("housekeeping@peniel.example");
    const mgmtToken = await loginAs("management@peniel.example");

    const maintList = await request(app)
      .get("/api/v1/staff/complaints")
      .set("Authorization", `Bearer ${maintToken}`);
    expect(maintList.status).toBe(200);
    expect(maintList.body.data).toHaveLength(1);
    expect(maintList.body.data[0].departmentKey).toBe("MAINTENANCE");

    const hkComplaintId = (
      await request(app)
        .get("/api/v1/staff/complaints")
        .set("Authorization", `Bearer ${hkToken}`)
    ).body.data[0].id;

    // Maintenance cannot view Housekeeping's complaint (out-of-scope returns 404 to prevent existence leak)
    const forbiddenDetail = await request(app)
      .get(`/api/v1/staff/complaints/${hkComplaintId}`)
      .set("Authorization", `Bearer ${maintToken}`);
    expect(forbiddenDetail.status).toBe(404);

    // Management sees both
    const mgmtList = await request(app)
      .get("/api/v1/staff/complaints")
      .set("Authorization", `Bearer ${mgmtToken}`);
    expect(mgmtList.status).toBe(200);
    expect(mgmtList.body.data).toHaveLength(2);
  });

  it("supports controlled v2 status transitions, updates, resolution approval, closure, and guest tracking", async () => {
    const { reference, trackingToken } = await submitSample("MAINTENANCE_FACILITIES", null);
    const facilityToken = await loginAs("facility@peniel.example");
    const mgmtToken = await loginAs("management@peniel.example");

    const listRes = await request(app)
      .get("/api/v1/staff/complaints")
      .set("Authorization", `Bearer ${mgmtToken}`);
    const complaintId = listRes.body.data[0].id;

    // SUBMITTED -> ASSIGNED (Management)
    const assignRes = await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/assign`)
      .set("Authorization", `Bearer ${mgmtToken}`)
      .send({ departmentKey: "FACILITY" });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.status).toBe("ASSIGNED");

    // Cannot jump directly from ASSIGNED to RESOLUTION_SUBMITTED
    const skipRes = await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/resolutions`)
      .set("Authorization", `Bearer ${facilityToken}`)
      .send({ summary: "Done without starting work" });
    expect(skipRes.status).toBe(409);

    // ASSIGNED -> IN_PROGRESS (Assigned Department)
    const inProgRes = await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/start-work`)
      .set("Authorization", `Bearer ${facilityToken}`);
    expect(inProgRes.status).toBe(200);
    expect(inProgRes.body.data.status).toBe("IN_PROGRESS");

    // Internal ComplaintUpdate notes are retired for DEPARTMENT (403 per COMM-7); Management posts GUEST_VISIBLE updates
    const deptNoteOmitted = await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/updates`)
      .set("Authorization", `Bearer ${facilityToken}`)
      .send({ message: "Internal technician diagnostic note." });
    expect(deptNoteOmitted.status).toBe(403);

    const deptNoteInternal = await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/updates`)
      .set("Authorization", `Bearer ${facilityToken}`)
      .send({ visibility: "INTERNAL", message: "Internal technician diagnostic note." });
    expect(deptNoteInternal.status).toBe(403);

    const updateRes = await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/updates`)
      .set("Authorization", `Bearer ${mgmtToken}`)
      .send({
        visibility: "GUEST_VISIBLE",
        message: "Technician is currently replacing the thermostat.",
      });
    expect(updateRes.status).toBe(201);
    expect(updateRes.body.data.visibility).toBe("GUEST_VISIBLE");

    // IN_PROGRESS -> RESOLUTION_SUBMITTED (Assigned Department)
    const proposedRes = await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/resolutions`)
      .set("Authorization", `Bearer ${facilityToken}`)
      .send({
        summary: "Thermostat replaced and hot water tested.",
      });
    expect(proposedRes.status).toBe(201);
    expect(proposedRes.body.data.status).toBe("RESOLUTION_SUBMITTED");

    // Department cannot approve/close; only Management can
    const deptClose = await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/resolutions/approve`)
      .set("Authorization", `Bearer ${facilityToken}`)
      .send({});
    expect(deptClose.status).toBe(403);

    const mgmtClose = await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/resolutions/approve`)
      .set("Authorization", `Bearer ${mgmtToken}`)
      .send({});
    expect(mgmtClose.status).toBe(200);
    expect(mgmtClose.body.data.status).toBe("CLOSED");

    // Guest Tracking Method 1: Token
    const tokenTrack = await request(app).get(`/api/v1/tracking/token/${trackingToken}`);
    expect(tokenTrack.status).toBe(200);
    expect(tokenTrack.body.data.reference).toBe(reference);
    expect(tokenTrack.body.data.status).toBe("CLOSED");
    expect(tokenTrack.body.data.resolutionSummary).toBe("Thermostat replaced and hot water tested.");
    expect(tokenTrack.body.data.updates).toHaveLength(1);
    expect(tokenTrack.body.data.updates[0].message).toBe(
      "Technician is currently replacing the thermostat."
    );
    expect(tokenTrack.body.data.departmentKey).toBeUndefined();

    // Guest Tracking Method 2: Manual reference + email (valid while non-expired)
    const manualTrack = await request(app).post("/api/v1/tracking/lookup").send({
      reference,
      email: "adaeze@example.com",
    });
    expect(manualTrack.status).toBe(200);
    expect(manualTrack.body.data.reference).toBe(reference);

    // Expired terminal tracking access is rejected with 404 on BOTH token and manual lookup
    await prisma.complaint.update({
      where: { id: complaintId },
      data: { trackingTokenExpiresAt: new Date(Date.now() - 1000) },
    });
    const expiredTrack = await request(app).get(`/api/v1/tracking/token/${trackingToken}`);
    expect(expiredTrack.status).toBe(404);
    const expiredManualTrack = await request(app).post("/api/v1/tracking/lookup").send({
      reference,
      email: "adaeze@example.com",
    });
    expect(expiredManualTrack.status).toBe(404);

    // Non-leaking identical 404 for wrong email vs wrong reference
    const wrongEmail = await request(app).post("/api/v1/tracking/lookup").send({
      reference,
      email: "wrong@example.com",
    });
    const wrongRef = await request(app).post("/api/v1/tracking/lookup").send({
      reference: "PEN-20261214-000000",
      email: "adaeze@example.com",
    });
    expect(wrongEmail.status).toBe(404);
    expect(wrongRef.status).toBe(404);
    expect(wrongEmail.body).toEqual(wrongRef.body);

    // Verify v2 outbox notifications (Management submission, guest confirmation, dept assignment, resolution proposal — NO automatic guest status/progress/close emails per Q-10)
    const notifications = await prisma.notification.findMany({
      where: { complaintId },
    });
    const types = notifications.map((n) => n.type);
    expect(types).toContain("INTERNAL_COMPLAINT_SUBMITTED_MGMT");
    expect(types).toContain("GUEST_CONFIRMATION");
    expect(types).toContain("INTERNAL_COMPLAINT_ASSIGNED");
    expect(types).toContain("INTERNAL_RESOLUTION_SUBMITTED");
    expect(types).not.toContain("GUEST_STATUS_UPDATE");
    expect(types).not.toContain("GUEST_PROGRESS_UPDATE");
    expect(types).not.toContain("GUEST_RESOLVED");
    expect(types).not.toContain("GUEST_CLOSED");
  });
});
