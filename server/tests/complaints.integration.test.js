import { describe, it, expect, beforeEach, afterAll } from "vitest";
import request from "supertest";
import express from "express";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { DEPARTMENTS } from "../src/config/complaint-routing.js";
import { env } from "../src/config/env.js";
import { createComplaintRateLimiter } from "../src/middlewares/rateLimitter.js";
import { seedDepartments } from "../prisma/seed-departments.js";

const validPayload = {
  guestName: "Jane Doe",
  roomNumber: "A-12",
  phone: "+2348012345678",
  email: "jane@example.com",
  category: "MAINTENANCE_ELECTRICAL",
  subject: "Air conditioner is not working",
  description: "The air conditioner in the bedroom does not turn on.",
};

describe("Complaint API integration tests", () => {
  beforeEach(async () => {
    await prisma.guestCommunication.deleteMany();
    await prisma.notification.deleteMany();
    await prisma.complaintUpdate.deleteMany();
    await prisma.complaintStatusHistory.deleteMany();
    await prisma.complaintResolution.deleteMany();
    await prisma.complaintAssignment.deleteMany();
    await prisma.complaint.deleteMany();
    await seedDepartments({ extraLegacyKeys: Object.keys(DEPARTMENTS) });
  });

  afterAll(async () => {
    await prisma.guestCommunication.deleteMany();
    await prisma.notification.deleteMany();
    await prisma.complaintUpdate.deleteMany();
    await prisma.complaintStatusHistory.deleteMany();
    await prisma.complaintResolution.deleteMany();
    await prisma.complaintAssignment.deleteMany();
    await prisma.complaint.deleteMany();
    await prisma.$disconnect();
  });

  it("GET /api/v1/complaints/categories returns all 9 public categories without internal emails", async () => {
    const res = await request(app).get("/api/v1/complaints/categories");
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(9);
    expect(JSON.stringify(res.body)).not.toContain("@example.com");
    expect(JSON.stringify(res.body)).not.toContain("departmentKey");
  });

  it("POST /api/v1/complaints persists complaint + notification snapshot and returns 201 with reference only", async () => {
    // Also include spoofed client fields to verify server ignores them
    const res = await request(app)
      .post("/api/v1/complaints")
      .send({
        ...validPayload,
        departmentKey: "FINANCE",
        reference: "PEN-FAKE-000000",
        toEmail: "attacker@evil.example",
      });

    expect(res.status).toBe(201);
    expect(res.body.message).toBe("Your complaint has been received.");
    expect(res.body.data.reference).toMatch(/^PEN-\d{8}-[A-F0-9]{6}$/);
    expect(res.body.data.reference).not.toBe("PEN-FAKE-000000");

    // Never expose internal recipient addresses or full complaint in response
    expect(JSON.stringify(res.body)).not.toContain("@example.com");
    expect(res.body.data.departmentKey).toBeUndefined();

    const complaints = await prisma.complaint.findMany({
      include: { notifications: true },
    });
    expect(complaints).toHaveLength(1);
    expect(complaints[0].departmentKey).toBe("MAINTENANCE");
    expect(complaints[0].reference).toBe(res.body.data.reference);

    expect(complaints[0].notifications).toHaveLength(2);
    const notif = complaints[0].notifications.find(
      (n) => n.type === "INTERNAL_NEW_COMPLAINT"
    );
    expect(notif).toBeDefined();
    expect(notif.status).toBe("PENDING");
    expect(notif.attempts).toBe(0);
    expect(notif.toEmail).toBe(DEPARTMENTS.MAINTENANCE.email);
    expect(notif.ccEmails).toContain(DEPARTMENTS.MAINTENANCE.headEmail);
    for (const mgmt of env.MANAGEMENT_CC_EMAILS) {
      expect(notif.ccEmails).toContain(mgmt);
    }
  });

  it("POST /api/v1/complaints rejects invalid input and persists nothing", async () => {
    const res = await request(app)
      .post("/api/v1/complaints")
      .send({
        ...validPayload,
        email: "invalid-email",
        category: "NOT_A_REAL_CATEGORY",
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Please correct the highlighted fields.");
    expect(res.body.errors.email).toBeTruthy();
    expect(res.body.errors.category).toBeTruthy();

    expect(await prisma.complaint.count()).toBe(0);
    expect(await prisma.notification.count()).toBe(0);
  });

  it("does not expose a public GET /api/v1/complaints listing endpoint", async () => {
    const res = await request(app).get("/api/v1/complaints");
    expect(res.status).toBe(404);
  });

  it("enforces rate limiting and returns 429 JSON", async () => {
    const limitedApp = express();
    limitedApp.use(express.json());
    limitedApp.post(
      "/limited",
      createComplaintRateLimiter({ limit: 2, windowMs: 60_000, skip: () => false }),
      (req, res) => res.status(201).json({ ok: true })
    );

    expect((await request(limitedApp).post("/limited").send({})).status).toBe(201);
    expect((await request(limitedApp).post("/limited").send({})).status).toBe(201);

    const third = await request(limitedApp).post("/limited").send({});
    expect(third.status).toBe(429);
    expect(third.body).toEqual({
      message: "Too many submissions. Please wait a moment and try again.",
    });
  });
});
