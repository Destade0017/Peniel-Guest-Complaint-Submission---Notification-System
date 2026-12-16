import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { isGuestTrackingAccessBlocked } from "../src/services/tracking.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Task 7A-FIX — Legacy Guest Tracking Revocation & Expiry Enforcement", () => {
  let mgmtToken;
  let facilityToken;

  beforeEach(async () => {
    await cleanTestDatabase(prisma);
    await seedDepartments({
      extraLegacyKeys: ["MAINTENANCE", "RESERVATIONS", "FINANCE", "FACILITIES"],
    });
    await seedStaffAccounts({ password: "TestPassword123!" });

    const passwordHash = await bcrypt.hash("TestPassword123!", 10);
    await prisma.staffAccount.create({
      data: {
        email: "facility@peniel.example",
        passwordHash,
        role: "DEPARTMENT",
        departmentKey: "FACILITY",
        displayName: "Facility Department",
        isActive: true,
      },
    });

    mgmtToken = await loginAs("management@peniel.example");
    facilityToken = await loginAs("facility@peniel.example");
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  async function submitComplaint(email = "guest.track@example.com") {
    const res = await request(app).post("/api/v1/complaints").send({
      guestName: "Sadiq Bello",
      roomNumber: "E-208",
      block: "EBENEZER",
      phone: "+2348099988877",
      email,
      category: "MAINTENANCE_FACILITIES",
      subject: "Curtain rail detached",
      description: "The bedroom curtain rail came loose from the wall bracket.",
    });
    expect(res.status).toBe(201);
    const complaint = await prisma.complaint.findUnique({
      where: { reference: res.body.data.reference },
    });
    const token = new URL(res.body.data.trackingUrl).searchParams.get("token");
    return { complaint, token, email };
  }

  describe("1. Shared isGuestTrackingAccessBlocked() Helper", () => {
    it("evaluates active, revoked, and terminal expiry rules deterministically", () => {
      const now = new Date("2026-12-20T12:00:00.000Z");
      const past = new Date("2026-12-19T12:00:00.000Z");
      const future = new Date("2027-01-10T12:00:00.000Z");

      expect(isGuestTrackingAccessBlocked(null, now)).toBe(true);
      expect(
        isGuestTrackingAccessBlocked(
          { status: "SUBMITTED", trackingTokenRevokedAt: past, trackingTokenExpiresAt: null },
          now
        )
      ).toBe(true);
      expect(
        isGuestTrackingAccessBlocked(
          { status: "SUBMITTED", trackingTokenRevokedAt: null, trackingTokenExpiresAt: null },
          now
        )
      ).toBe(false);
      // Active complaint with legacy past 90-day expiry stays accessible
      expect(
        isGuestTrackingAccessBlocked(
          { status: "IN_PROGRESS", trackingTokenRevokedAt: null, trackingTokenExpiresAt: past },
          now
        )
      ).toBe(false);
      // Non-expired terminal complaints stay accessible
      expect(
        isGuestTrackingAccessBlocked(
          { status: "CLOSED", trackingTokenRevokedAt: null, trackingTokenExpiresAt: future },
          now
        )
      ).toBe(false);
      expect(
        isGuestTrackingAccessBlocked(
          { status: "REJECTED", trackingTokenRevokedAt: null, trackingTokenExpiresAt: future },
          now
        )
      ).toBe(false);
      // Expired terminal complaints (<= now) are blocked
      expect(
        isGuestTrackingAccessBlocked(
          { status: "CLOSED", trackingTokenRevokedAt: null, trackingTokenExpiresAt: now },
          now
        )
      ).toBe(true);
      expect(
        isGuestTrackingAccessBlocked(
          { status: "REJECTED", trackingTokenRevokedAt: null, trackingTokenExpiresAt: past },
          now
        )
      ).toBe(true);
    });
  });

  describe("2. Revocation, Regeneration, Active Legacy Expiry & Privacy Parity", () => {
    it("blocks revoked complaints on both endpoints, restores access on regeneration, preserves active legacy expiry, and strips all internal/PII fields", async () => {
      const { complaint, token, email } = await submitComplaint();

      // Active complaint with null expiry -> 200 on both endpoints
      const activeLookup = await request(app)
        .post("/api/v1/tracking/lookup")
        .send({ reference: complaint.reference.toLowerCase(), email: `  ${email.toUpperCase()}  ` });
      expect(activeLookup.status).toBe(200);
      expect(activeLookup.body.data.reference).toBe(complaint.reference);

      // Privacy check: no guest PII, internal notes, tracking hash, or internal fields
      const serialized = JSON.stringify(activeLookup.body);
      expect(serialized).not.toContain(email);
      expect(serialized).not.toContain("+2348099988877");
      expect(serialized).not.toContain("Sadiq Bello");
      expect(serialized).not.toContain(complaint.trackingTokenHash);
      expect(activeLookup.body.data.trackingTokenRevokedAt).toBeUndefined();
      expect(activeLookup.body.data.trackingTokenExpiresAt).toBeUndefined();

      // Active complaint with legacy past expiry timestamp -> STILL 200 on both endpoints
      await prisma.complaint.update({
        where: { id: complaint.id },
        data: { trackingTokenExpiresAt: new Date("2026-01-01T00:00:00.000Z") },
      });
      expect(
        (await request(app).get(`/api/v1/tracking/token/${token}`)).status
      ).toBe(200);
      expect(
        (
          await request(app)
            .post("/api/v1/tracking/lookup")
            .send({ reference: complaint.reference, email })
        ).status
      ).toBe(200);

      // Revoke tracking token -> BOTH token and legacy lookup return generic 404
      const revokeRes = await request(app)
        .post(`/api/v1/staff/complaints/${complaint.id}/tracking-token/revoke`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(revokeRes.status).toBe(200);

      const revokedTokenRes = await request(app).get(`/api/v1/tracking/token/${token}`);
      const revokedLookupRes = await request(app)
        .post("/api/v1/tracking/lookup")
        .send({ reference: complaint.reference, email });
      const wrongCredsRes = await request(app)
        .post("/api/v1/tracking/lookup")
        .send({ reference: complaint.reference, email: "other@example.com" });

      expect(revokedTokenRes.status).toBe(404);
      expect(revokedLookupRes.status).toBe(404);
      // Identical generic non-leaking 404 body for revoked vs wrong credentials
      expect(revokedLookupRes.body).toEqual(wrongCredsRes.body);

      // Regenerate tracking token -> restores legacy lookup AND new token access (old token stays 404)
      const regenRes = await request(app)
        .post(`/api/v1/staff/complaints/${complaint.id}/tracking-token/regenerate`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(regenRes.status).toBe(200);
      const newToken = regenRes.body.data.trackingToken;

      expect((await request(app).get(`/api/v1/tracking/token/${token}`)).status).toBe(404);
      expect((await request(app).get(`/api/v1/tracking/token/${newToken}`)).status).toBe(200);
      expect(
        (
          await request(app)
            .post("/api/v1/tracking/lookup")
            .send({ reference: complaint.reference, email })
        ).status
      ).toBe(200);
    });
  });

  describe("3. Terminal Expiry (CLOSED & REJECTED), Anonymisation & Strict Validation", () => {
    it("enforces terminal expiry for CLOSED and REJECTED, blocks anonymised complaints with generic 404, and rejects unexpected payload fields with 400", async () => {
      // Strict validation: unexpected property -> 400
      const extraFieldRes = await request(app).post("/api/v1/tracking/lookup").send({
        reference: "PEN-20261216-ABCDEF",
        email: "guest@example.com",
        unexpectedField: "blocked",
      });
      expect(extraFieldRes.status).toBe(400);

      const wrongRefRes = await request(app).post("/api/v1/tracking/lookup").send({
        reference: "PEN-20261216-000000",
        email: "nobody@example.com",
      });
      expect(wrongRefRes.status).toBe(404);

      // 1. CLOSED complaint: accessible before expiry, blocked after expiry on BOTH endpoints
      const { complaint: closedComp, token: closedToken, email: closedEmail } =
        await submitComplaint("closed.guest@example.com");

      await request(app)
        .post(`/api/v1/staff/complaints/${closedComp.id}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY" });
      await request(app)
        .post(`/api/v1/staff/complaints/${closedComp.id}/start-work`)
        .set("Authorization", `Bearer ${facilityToken}`);
      await request(app)
        .post(`/api/v1/staff/complaints/${closedComp.id}/resolutions`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ summary: "Re-mounted curtain rail securely." });
      await request(app)
        .post(`/api/v1/staff/complaints/${closedComp.id}/resolutions/approve`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({});

      // Non-expired CLOSED -> 200
      expect(
        (
          await request(app)
            .post("/api/v1/tracking/lookup")
            .send({ reference: closedComp.reference, email: closedEmail })
        ).status
      ).toBe(200);

      // Expired CLOSED -> generic 404 on both endpoints
      await prisma.complaint.update({
        where: { id: closedComp.id },
        data: { trackingTokenExpiresAt: new Date("2026-01-01T00:00:00.000Z") },
      });
      expect((await request(app).get(`/api/v1/tracking/token/${closedToken}`)).status).toBe(404);
      const expiredClosedLookup = await request(app)
        .post("/api/v1/tracking/lookup")
        .send({ reference: closedComp.reference, email: closedEmail });
      expect(expiredClosedLookup.status).toBe(404);
      expect(expiredClosedLookup.body).toEqual(wrongRefRes.body);

      // 2. REJECTED complaint: accessible before expiry (no rejectionReason leaked), blocked after expiry
      const { complaint: rejComp, token: rejToken, email: rejEmail } = await submitComplaint(
        "rejected.guest@example.com"
      );
      await request(app)
        .post(`/api/v1/staff/complaints/${rejComp.id}/reject`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ reason: "INTERNAL_SECRET_REJECTION_REASON" });

      const validRejLookup = await request(app)
        .post("/api/v1/tracking/lookup")
        .send({ reference: rejComp.reference, email: rejEmail });
      expect(validRejLookup.status).toBe(200);
      expect(validRejLookup.body.data.status).toBe("REJECTED");
      expect(JSON.stringify(validRejLookup.body)).not.toContain("INTERNAL_SECRET_REJECTION_REASON");

      await prisma.complaint.update({
        where: { id: rejComp.id },
        data: { trackingTokenExpiresAt: new Date("2026-01-01T00:00:00.000Z") },
      });
      expect((await request(app).get(`/api/v1/tracking/token/${rejToken}`)).status).toBe(404);
      const expiredRejLookup = await request(app)
        .post("/api/v1/tracking/lookup")
        .send({ reference: rejComp.reference, email: rejEmail });
      expect(expiredRejLookup.status).toBe(404);
      expect(expiredRejLookup.body).toEqual(wrongRefRes.body);

      // 3. Anonymised complaint (email = null) -> identical generic 404
      const { complaint: anonComp, email: anonEmail } = await submitComplaint(
        "anon.guest@example.com"
      );
      await prisma.complaint.update({
        where: { id: anonComp.id },
        data: { email: null },
      });
      const anonLookup = await request(app)
        .post("/api/v1/tracking/lookup")
        .send({ reference: anonComp.reference, email: anonEmail });
      expect(anonLookup.status).toBe(404);
      expect(anonLookup.body).toEqual(wrongRefRes.body);
    });
  });
});
