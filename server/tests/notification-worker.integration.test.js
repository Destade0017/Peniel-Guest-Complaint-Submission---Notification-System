import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import request from "supertest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import {
  claimNextNotification,
  processNextNotification,
} from "../src/workers/notification.worker.js";
import { DEPARTMENTS } from "../src/config/complaint-routing.js";
import { env } from "../src/config/env.js";
import { seedDepartments } from "../prisma/seed-departments.js";

const validPayload = {
  guestName: "Chidi Okafor",
  roomNumber: "B-04",
  phone: "+2348098765432",
  email: "chidi@example.com",
  category: "PLUMBING_WATER",
  subject: "Bathroom sink leaking",
  description: "Water is leaking steadily from the pipe under the bathroom sink.",
};

describe("Notification outbox & worker integration tests", () => {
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

  it("delivers notification using stored snapshots, omits Reply-To, and marks SENT", async () => {
    const res = await request(app).post("/api/v1/complaints").send(validPayload);
    expect(res.status).toBe(201);
    // Isolate single INTERNAL_NEW_COMPLAINT notification for retry test
    await prisma.notification.deleteMany({ where: { type: "GUEST_CONFIRMATION" } });

    const sendEmail = vi.fn().mockResolvedValue({
      ok: true,
      providerMessageId: "re_msg_123456",
    });

    const processed = await processNextNotification({ sendEmail });
    expect(processed).not.toBeNull();
    expect(processed.status).toBe("SENT");
    expect(processed.providerMessageId).toBe("re_msg_123456");
    expect(processed.sentAt).toBeInstanceOf(Date);
    expect(processed.attempts).toBe(1);

    expect(sendEmail).toHaveBeenCalledTimes(1);
    const callArg = sendEmail.mock.calls[0][0];
    expect(callArg.to).toBe(DEPARTMENTS.MAINTENANCE.email);
    expect(callArg.cc).toContain(DEPARTMENTS.MAINTENANCE.headEmail);
    for (const mgmt of env.MANAGEMENT_CC_EMAILS) {
      expect(callArg.cc).toContain(mgmt);
    }
    expect(callArg.replyTo).toBeUndefined();
    expect(callArg.subject).toBe(
      `New Guest Complaint ${res.body.data.reference} — Plumbing / Water Supply`
    );
    expect(callArg.idempotencyKey).toBe(`peniel-notification-${processed.id}`);
  });

  it("keeps complaint saved and schedules bounded retries on transient provider failure, then marks FAILED", async () => {
    const res = await request(app).post("/api/v1/complaints").send(validPayload);
    expect(res.status).toBe(201);
    // Isolate single INTERNAL_NEW_COMPLAINT notification for retry test
    await prisma.notification.deleteMany({ where: { type: "GUEST_CONFIRMATION" } });

    const failingSend = vi.fn().mockResolvedValue({
      ok: false,
      retryable: true,
      errorCode: "RESEND_503",
      errorMessage: "Service temporarily unavailable",
    });

    // Attempt 1 (maxAttempts = 2) -> rescheduled as PENDING
    const first = await processNextNotification({ sendEmail: failingSend, maxAttempts: 2 });
    expect(first.status).toBe("PENDING");
    expect(first.attempts).toBe(1);
    expect(first.nextAttemptAt).toBeInstanceOf(Date);
    expect(first.lastErrorCode).toBe("RESEND_503");

    // Fast-forward nextAttemptAt so worker can pick up attempt 2
    await prisma.notification.update({
      where: { id: first.id },
      data: { nextAttemptAt: new Date(Date.now() - 1000) },
    });

    // Attempt 2 (reaches maxAttempts = 2) -> permanently FAILED
    const second = await processNextNotification({ sendEmail: failingSend, maxAttempts: 2 });
    expect(second.status).toBe("FAILED");
    expect(second.attempts).toBe(2);
    expect(second.nextAttemptAt).toBeNull();

    // Further worker poll does NOT pick it up again
    const third = await processNextNotification({ sendEmail: failingSend, maxAttempts: 2 });
    expect(third).toBeNull();

    // Complaint was never lost or deleted
    const complaint = await prisma.complaint.findUnique({
      where: { reference: res.body.data.reference },
    });
    expect(complaint).not.toBeNull();
  });

  it("immediately marks non-retryable provider errors as FAILED without retrying", async () => {
    const res = await request(app).post("/api/v1/complaints").send(validPayload);
    expect(res.status).toBe(201);
    // Isolate single INTERNAL_NEW_COMPLAINT notification for retry test
    await prisma.notification.deleteMany({ where: { type: "GUEST_CONFIRMATION" } });

    const authErrorSend = vi.fn().mockResolvedValue({
      ok: false,
      retryable: false,
      errorCode: "RESEND_401",
      errorMessage: "Invalid API key",
    });

    const processed = await processNextNotification({ sendEmail: authErrorSend, maxAttempts: 5 });
    expect(processed.status).toBe("FAILED");
    expect(processed.attempts).toBe(1);
    expect(processed.lastErrorCode).toBe("RESEND_401");

    // Complaint still exists
    expect(await prisma.complaint.count()).toBe(1);
  });

  it("prevents duplicate claiming when two workers poll concurrently", async () => {
    const res = await request(app).post("/api/v1/complaints").send(validPayload);
    expect(res.status).toBe(201);
    // Isolate single INTERNAL_NEW_COMPLAINT notification for retry test
    await prisma.notification.deleteMany({ where: { type: "GUEST_CONFIRMATION" } });

    const [claimA, claimB] = await Promise.all([
      claimNextNotification(),
      claimNextNotification(),
    ]);

    const claimed = [claimA, claimB].filter(Boolean);
    expect(claimed).toHaveLength(1);
    expect(claimed[0].status).toBe("PROCESSING");
    expect(claimed[0].attempts).toBe(1);
  });
});
