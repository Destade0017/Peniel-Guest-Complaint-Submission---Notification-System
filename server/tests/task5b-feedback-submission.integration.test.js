import request from "supertest";
import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { FEEDBACK_KINDS, FEEDBACK_TOPICS } from "../src/config/feedback-topics.js";
import { resolveManagementRecipients } from "../src/config/complaint-routing.js";
import { submitFeedback } from "../src/services/feedback.service.js";
import { processNextNotification } from "../src/workers/notification.worker.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

describe("Task 5B — Guest Feedback Submission Backend (POST /api/v1/feedback)", () => {
  beforeEach(async () => {
    await cleanTestDatabase(prisma);
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  describe("1. Successful submissions (anonymous, contact-provided, rating, all topics & kinds)", () => {
    it("accepts an anonymous submission without rating or contact details and creates activity, audit, and Management notification", async () => {
      const res = await request(app)
        .post("/api/v1/feedback")
        .set("X-Request-Id", "req-fb-anon-1")
        .send({
          kind: "GENERAL",
          topic: "Overall Experience",
          message: "Clean apartments and very polite staff during my weekend stay.",
        });

      expect(res.status).toBe(201);
      expect(res.body.message).toBeTruthy();
      expect(Object.keys(res.body.data).sort()).toEqual(["createdAt", "reference", "status"]);
      expect(res.body.data.reference).toMatch(/^FB-\d{8}-[A-F0-9]{6}$/);
      expect(res.body.data.status).toBe("NEW");

      // No tracking token or URL returned
      expect(res.body.data.trackingToken).toBeUndefined();
      expect(res.body.data.trackingUrl).toBeUndefined();

      const dbFeedback = await prisma.feedback.findUnique({
        where: { reference: res.body.data.reference },
      });
      expect(dbFeedback).toMatchObject({
        kind: "GENERAL",
        topic: "Overall Experience",
        status: "NEW",
        rating: null,
        guestName: null,
        email: null,
        phone: null,
        roomNumber: null,
        block: null,
      });

      // Initial FeedbackActivity
      const activities = await prisma.feedbackActivity.findMany({
        where: { feedbackId: dbFeedback.id },
      });
      expect(activities).toHaveLength(1);
      expect(activities[0]).toMatchObject({
        actorAccountId: null,
        actorRole: "SYSTEM",
        actorLabel: "System",
        action: "FEEDBACK_SUBMITTED",
        fromStatus: null,
        toStatus: "NEW",
      });

      // FEEDBACK_SUBMITTED AuditEvent with SYSTEM actor and zero PII/message
      const audits = await prisma.auditEvent.findMany({
        where: { entityType: "FEEDBACK", entityId: dbFeedback.id },
      });
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        actorAccountId: null,
        actorRole: "SYSTEM",
        actorLabel: "System",
        action: "FEEDBACK_SUBMITTED",
        requestId: "req-fb-anon-1",
      });
      expect(audits[0].metadata).toMatchObject({
        reference: dbFeedback.reference,
        kind: "GENERAL",
        topic: "Overall Experience",
        hasRating: false,
        isAnonymous: true,
      });
      expect(JSON.stringify(audits[0].metadata)).not.toContain("Clean apartments");

      // Management-only INTERNAL_FEEDBACK_RECEIVED notification linked to Feedback (not Complaint)
      const expectedMgmt = resolveManagementRecipients();
      const notifs = await prisma.notification.findMany();
      expect(notifs).toHaveLength(1);
      expect(notifs[0]).toMatchObject({
        complaintId: null,
        feedbackId: dbFeedback.id,
        type: "INTERNAL_FEEDBACK_RECEIVED",
        toEmail: expectedMgmt.to,
        ccEmails: expectedMgmt.cc,
        status: "PENDING",
      });
      expect(notifs[0].payload).toEqual({
        kind: "GENERAL",
        topic: "Overall Experience",
        requestId: "req-fb-anon-1",
      });

      // Verify worker dispatches INTERNAL_FEEDBACK_RECEIVED cleanly
      const sendEmail = vi.fn().mockResolvedValue({ ok: true, providerMessageId: "re_fb_1" });
      const processed = await processNextNotification({ sendEmail });
      expect(processed.status).toBe("SENT");
      expect(sendEmail).toHaveBeenCalledTimes(1);
      expect(sendEmail.mock.calls[0][0].to).toBe(expectedMgmt.to);
    });

    it("accepts submission with optional contact details, room, block, and rating without leaking PII in response, audit, or notification payload", async () => {
      const res = await request(app).post("/api/v1/feedback").send({
        kind: "COMPLIMENT",
        topic: "Staff",
        message: "Reception was very helpful and quick with check-in.",
        rating: 5,
        guestName: "  Adaeze   Nwosu  ",
        email: "Adaeze.Feedback@Example.COM ",
        phone: "+234 801 234 5678",
        roomNumber: " E-204 ",
        block: "EBENEZER",
      });

      expect(res.status).toBe(201);
      const serializedResponse = JSON.stringify(res.body);
      expect(serializedResponse).not.toContain("Adaeze");
      expect(serializedResponse).not.toContain("adaeze.feedback@example.com");
      expect(serializedResponse).not.toContain("234 801");
      expect(serializedResponse).not.toContain("E-204");

      const dbFeedback = await prisma.feedback.findUnique({
        where: { reference: res.body.data.reference },
      });
      expect(dbFeedback).toMatchObject({
        kind: "COMPLIMENT",
        topic: "Staff",
        rating: 5,
        guestName: "Adaeze Nwosu",
        email: "adaeze.feedback@example.com",
        phone: "+234 801 234 5678",
        roomNumber: "E-204",
        block: "EBENEZER",
      });

      // Zero guest email queued — only 1 INTERNAL_FEEDBACK_RECEIVED notification to Management
      const notifs = await prisma.notification.findMany({ where: { feedbackId: dbFeedback.id } });
      expect(notifs).toHaveLength(1);
      expect(notifs[0].type).toBe("INTERNAL_FEEDBACK_RECEIVED");
      expect(notifs[0].toEmail).not.toBe("adaeze.feedback@example.com");
      expect(JSON.stringify(notifs[0].payload)).not.toContain("adaeze.feedback@example.com");
      expect(JSON.stringify(notifs[0].payload)).not.toContain("Adaeze");

      const audit = await prisma.auditEvent.findFirst({ where: { entityId: dbFeedback.id } });
      const serializedAudit = JSON.stringify(audit.metadata);
      expect(serializedAudit).not.toContain("Adaeze");
      expect(serializedAudit).not.toContain("adaeze.feedback@example.com");
      expect(serializedAudit).not.toContain("234");
      expect(serializedAudit).not.toContain("E-204");
      expect(serializedAudit).not.toContain("Reception was very helpful");
    });

    it("supports all 8 approved topics and all 3 feedback kinds with unique references", async () => {
      expect(FEEDBACK_TOPICS).toHaveLength(8);
      expect(FEEDBACK_KINDS).toEqual(["GENERAL", "SUGGESTION", "COMPLIMENT"]);

      const refs = new Set();
      for (let i = 0; i < FEEDBACK_TOPICS.length; i += 1) {
        const topic = FEEDBACK_TOPICS[i];
        const kind = FEEDBACK_KINDS[i % FEEDBACK_KINDS.length];
        const res = await request(app).post("/api/v1/feedback").send({
          kind,
          topic,
          message: `Feedback regarding ${topic} (${kind}).`,
          rating: (i % 5) + 1,
        });
        expect(res.status).toBe(201);
        refs.add(res.body.data.reference);
      }

      expect(refs.size).toBe(8);
      expect(await prisma.feedback.count()).toBe(8);
      expect(await prisma.complaint.count()).toBe(0);
    });
  });

  describe("2. Validation & client-supplied privileged field protection", () => {
    const validBase = {
      kind: "SUGGESTION",
      topic: "Food",
      message: "Please consider adding more vegetarian breakfast options.",
    };

    it("rejects missing/invalid kind, topic, message, rating, optional contact fields, and invalid payload types", async () => {
      // Missing message
      expect(
        (await request(app).post("/api/v1/feedback").send({ kind: "GENERAL", topic: "Food" }))
          .status
      ).toBe(400);

      // Missing kind
      expect(
        (
          await request(app)
            .post("/api/v1/feedback")
            .send({ topic: "Food", message: validBase.message })
        ).status
      ).toBe(400);

      // Invalid kind
      expect(
        (await request(app).post("/api/v1/feedback").send({ ...validBase, kind: "COMPLAINT" }))
          .status
      ).toBe(400);

      // Invalid topic
      expect(
        (await request(app).post("/api/v1/feedback").send({ ...validBase, topic: "Parking" }))
          .status
      ).toBe(400);

      // Invalid rating values (0, 6, float, string)
      for (const badRating of [0, 6, 3.5, "5", true]) {
        expect(
          (await request(app).post("/api/v1/feedback").send({ ...validBase, rating: badRating }))
            .status
        ).toBe(400);
      }

      // Invalid optional contact fields & block
      expect(
        (await request(app).post("/api/v1/feedback").send({ ...validBase, email: "not-an-email" }))
          .status
      ).toBe(400);
      expect(
        (await request(app).post("/api/v1/feedback").send({ ...validBase, phone: "abc" })).status
      ).toBe(400);
      expect(
        (await request(app).post("/api/v1/feedback").send({ ...validBase, block: "ZION" })).status
      ).toBe(400);
      expect(
        (await request(app).post("/api/v1/feedback").send({ ...validBase, guestName: "A" })).status
      ).toBe(400);

      // Invalid payload type (array)
      expect((await request(app).post("/api/v1/feedback").send(["bad"])).status).toBe(400);

      expect(await prisma.feedback.count()).toBe(0);
    });

    it("ignores client-supplied status, reference, departmentKey, and privileged fields", async () => {
      const res = await request(app).post("/api/v1/feedback").send({
        ...validBase,
        status: "ARCHIVED",
        reference: "FB-99999999-FORGED",
        departmentKey: "FACILITY",
        actorRole: "MANAGEMENT",
        notificationType: "GUEST_CONFIRMATION",
      });

      expect(res.status).toBe(201);
      expect(res.body.data.reference).not.toBe("FB-99999999-FORGED");
      expect(res.body.data.status).toBe("NEW");

      const dbFeedback = await prisma.feedback.findUnique({
        where: { reference: res.body.data.reference },
      });
      expect(dbFeedback.status).toBe("NEW");
      expect(dbFeedback.reference).not.toBe("FB-99999999-FORGED");
    });
  });

  describe("3. Transaction integrity & reference collision retry", () => {
    const validBase = {
      kind: "SUGGESTION",
      topic: "Facilities",
      message: "Adding a water dispenser in the lobby would be great.",
    };

    it("rolls back feedback, activity, and notification when audit recording fails", async () => {
      await expect(
        submitFeedback(validBase, {
          auditRecorder: async () => {
            throw new Error("Simulated feedback audit failure");
          },
        })
      ).rejects.toThrow("Simulated feedback audit failure");

      expect(await prisma.feedback.count()).toBe(0);
      expect(await prisma.feedbackActivity.count()).toBe(0);
      expect(await prisma.notification.count()).toBe(0);
      expect(await prisma.auditEvent.count()).toBe(0);
    });

    it("rolls back feedback, activity, and audit when outbox notification creation fails", async () => {
      await expect(
        submitFeedback(validBase, {
          notificationCreator: async () => {
            throw new Error("Simulated feedback outbox failure");
          },
        })
      ).rejects.toThrow("Simulated feedback outbox failure");

      expect(await prisma.feedback.count()).toBe(0);
      expect(await prisma.feedbackActivity.count()).toBe(0);
      expect(await prisma.notification.count()).toBe(0);
      expect(await prisma.auditEvent.count()).toBe(0);
    });

    it("retries safely on unique feedback reference collision", async () => {
      // Seed an existing feedback with a colliding reference
      const first = await submitFeedback(validBase, {
        referenceGenerator: () => "FB-20261216-AAAAAA",
      });
      expect(first.reference).toBe("FB-20261216-AAAAAA");

      const generator = vi
        .fn()
        .mockReturnValueOnce("FB-20261216-AAAAAA")
        .mockReturnValueOnce("FB-20261216-BBBBBB");

      const second = await submitFeedback(validBase, { referenceGenerator: generator });
      expect(second.reference).toBe("FB-20261216-BBBBBB");
      expect(generator).toHaveBeenCalledTimes(2);
      expect(await prisma.feedback.count()).toBe(2);
    });
  });
});
