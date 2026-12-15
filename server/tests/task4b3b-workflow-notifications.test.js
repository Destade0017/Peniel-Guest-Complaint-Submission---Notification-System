import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import prisma from "../src/db/prisma.js";
import {
  CANONICAL_DEPARTMENTS,
  resolveDepartmentRecipients,
  resolveManagementRecipients,
} from "../src/config/complaint-routing.js";
import { buildNotificationEmail } from "../src/email/complaint-email.template.js";
import { processNextNotification } from "../src/workers/notification.worker.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

const PHONE_SENTINEL = "guest-pii-phone-sentinel";
const EMAIL_SENTINEL = "guest-pii-email-sentinel@example.com";
const TRACKING_TOKEN_SENTINEL = "tracking-token-sentinel-xyz";
const TRACKING_URL_SENTINEL = `http://localhost:5173/track?token=${TRACKING_TOKEN_SENTINEL}`;
const REJECTION_SENTINEL = "internal-rejection-reason-sentinel";
const ESCALATION_SENTINEL = "internal-escalation-secret-sentinel";

describe("Task 4B-3B — Recipient Resolution Helpers", () => {
  it("resolves valid canonical department recipients with trimming and deduplication", () => {
    const facility = resolveDepartmentRecipients("FACILITY");
    expect(facility.departmentKey).toBe("FACILITY");
    expect(facility.to).toBe(CANONICAL_DEPARTMENTS.FACILITY.email);
    expect(facility.cc).toEqual([CANONICAL_DEPARTMENTS.FACILITY.headEmail]);

    const trimmed = resolveDepartmentRecipients("  ppcm  ", {
      departments: {
        PPCM: {
          name: "People, Process and Culture Management (PPCM)",
          email: "  PPCM@Example.COM ",
          headEmail: "  PPCM.Head@Example.com  ",
        },
      },
    });
    expect(trimmed).toEqual({
      departmentKey: "PPCM",
      departmentName: "People, Process and Culture Management (PPCM)",
      to: "ppcm@example.com",
      cc: ["ppcm.head@example.com"],
    });

    const deduped = resolveDepartmentRecipients("IT", {
      departments: {
        IT: {
          name: "IT",
          email: "it@example.com",
          headEmail: " IT@example.com ",
        },
      },
    });
    expect(deduped.to).toBe("it@example.com");
    expect(deduped.cc).toEqual([]);
  });

  it("handles missing headEmail safely and rejects missing primary email, invalid emails, unknown, inactive, and FRONT_DESK", () => {
    const noHead = resolveDepartmentRecipients("IT", {
      departments: {
        IT: { name: "IT", email: "it@example.com", headEmail: "" },
      },
    });
    expect(noHead.to).toBe("it@example.com");
    expect(noHead.cc).toEqual([]);

    expect(() =>
      resolveDepartmentRecipients("IT", {
        departments: { IT: { name: "IT", email: "", headEmail: "head@example.com" } },
      })
    ).toThrow(/Department email is not configured/);

    expect(() =>
      resolveDepartmentRecipients("IT", {
        departments: { IT: { name: "IT", email: "not-an-email", headEmail: "head@example.com" } },
      })
    ).toThrow(/Invalid department email/);

    expect(() =>
      resolveDepartmentRecipients("IT", {
        departments: { IT: { name: "IT", email: "it@example.com", headEmail: "bad-head" } },
      })
    ).toThrow(/Invalid department head email/);

    expect(() => resolveDepartmentRecipients("UNKNOWN_DEPT")).toThrow(
      /not an assignable canonical department/
    );
    expect(() => resolveDepartmentRecipients("FRONT_DESK")).toThrow(
      /not an assignable canonical department/
    );
    expect(() =>
      resolveDepartmentRecipients("IT", {
        departments: {
          IT: { name: "IT", email: "it@example.com", headEmail: "head@example.com", isActive: false },
        },
      })
    ).toThrow(/inactive or not assignable/);
  });

  it("validates, trims, and deduplicates Management recipients and fails closed when missing/invalid", () => {
    const mgmt = resolveManagementRecipients({
      managementCc: [" GM@Example.com ", "gm@example.com", " ops.director@example.com "],
    });
    expect(mgmt).toEqual({
      to: "gm@example.com",
      cc: ["ops.director@example.com"],
    });

    expect(() => resolveManagementRecipients({ managementCc: [] })).toThrow(
      /At least one valid management recipient/
    );
    expect(() => resolveManagementRecipients({ managementCc: ["bad-email"] })).toThrow(
      /Invalid management email/
    );
  });
});

describe("Task 4B-3B — Workflow Email Templates & Security", () => {
  const baseComplaint = {
    reference: "PEN-20261215-ABC123",
    createdAt: new Date("2026-12-15T10:00:00.000Z"),
    guestName: "Adaeze <script>alert(1)</script> Nwosu",
    roomNumber: "E-204",
    block: "EBENEZER",
    phone: PHONE_SENTINEL,
    email: EMAIL_SENTINEL,
    category: "MAINTENANCE_FACILITIES",
    suggestedDepartmentKey: "FACILITY",
    departmentKey: "FACILITY",
    subject: "Leaking pipe <img src=x onerror=alert(1)>",
    description: "Water leaking under sink.\n<b>Urgent</b>",
    rejectionReason: REJECTION_SENTINEL,
    escalationReason: ESCALATION_SENTINEL,
    trackingTokenHash: TRACKING_TOKEN_SENTINEL,
  };

  it("renders INTERNAL_COMPLAINT_ASSIGNED with operational details, HTML escaping, and ZERO guest phone/email or tracking token leakage", () => {
    const email = buildNotificationEmail({
      type: "INTERNAL_COMPLAINT_ASSIGNED",
      createdAt: new Date("2026-12-15T10:30:00.000Z"),
      complaint: baseComplaint,
      payload: {
        departmentKey: "FACILITY",
        assignedByLabel: "Peniel Management",
        reason: "Inspect <script>bad()</script> valve",
        trackingToken: TRACKING_TOKEN_SENTINEL,
        trackingUrl: TRACKING_URL_SENTINEL,
      },
    });

    expect(email.subject).toBe("Complaint Assigned [PEN-20261215-ABC123] — Maintenance & Facilities");
    expect(email.text).toContain("PEN-20261215-ABC123");
    expect(email.text).toContain("EBENEZER");
    expect(email.text).toContain("E-204");
    expect(email.text).toContain("FACILITY");
    expect(email.text).toContain("/staff");

    // HTML escaping
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<img ");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).toContain("&lt;img ");

    // Zero guest PII or tracking token / secret leakage
    for (const content of [email.subject, email.text, email.html]) {
      expect(content).not.toContain(PHONE_SENTINEL);
      expect(content).not.toContain(EMAIL_SENTINEL);
      expect(content).not.toContain(TRACKING_TOKEN_SENTINEL);
      expect(content).not.toContain(TRACKING_URL_SENTINEL);
      expect(content).not.toContain(REJECTION_SENTINEL);
      expect(content).not.toContain(ESCALATION_SENTINEL);
    }
  });

  it("renders INTERNAL_RESOLUTION_SUBMITTED for Management with HTML escaping and no tracking token leakage", () => {
    const email = buildNotificationEmail({
      type: "INTERNAL_RESOLUTION_SUBMITTED",
      createdAt: new Date("2026-12-15T12:00:00.000Z"),
      complaint: baseComplaint,
      payload: {
        departmentKey: "FACILITY",
        submittedByLabel: "Facility Department",
        resolutionSummary: "Replaced pipe <script>xss()</script> & tested.",
        trackingToken: TRACKING_TOKEN_SENTINEL,
      },
    });

    expect(email.subject).toBe(
      "Resolution Proposed [PEN-20261215-ABC123] — Management Review Required"
    );
    expect(email.text).toContain("FACILITY");
    expect(email.text).toContain("Facility Department");
    expect(email.text).toContain("Replaced pipe");
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).not.toContain(TRACKING_TOKEN_SENTINEL);
    expect(email.text).not.toContain(TRACKING_TOKEN_SENTINEL);
  });

  it("renders INTERNAL_RESOLUTION_RETURNED for assigned department with HTML escaping and ZERO guest phone/email leakage", () => {
    const email = buildNotificationEmail({
      type: "INTERNAL_RESOLUTION_RETURNED",
      createdAt: new Date("2026-12-15T13:00:00.000Z"),
      complaint: baseComplaint,
      payload: {
        departmentKey: "FACILITY",
        reviewedByLabel: "Peniel Management",
        reviewNote: "Please attach <b>pressure test</b> confirmation.",
        trackingToken: TRACKING_TOKEN_SENTINEL,
        trackingUrl: TRACKING_URL_SENTINEL,
      },
    });

    expect(email.subject).toBe(
      "Resolution Returned [PEN-20261215-ABC123] — Further Action Required"
    );
    expect(email.text).toContain("pressure test");
    expect(email.html).not.toContain("<b>pressure test</b>");
    expect(email.html).toContain("&lt;b&gt;pressure test&lt;/b&gt;");

    for (const content of [email.subject, email.text, email.html]) {
      expect(content).not.toContain(PHONE_SENTINEL);
      expect(content).not.toContain(EMAIL_SENTINEL);
      expect(content).not.toContain(TRACKING_TOKEN_SENTINEL);
      expect(content).not.toContain(TRACKING_URL_SENTINEL);
      expect(content).not.toContain(REJECTION_SENTINEL);
    }
  });

  it("includes block and suggested department in INTERNAL_COMPLAINT_SUBMITTED_MGMT HTML consistently with plain text", () => {
    const email = buildNotificationEmail({
      type: "INTERNAL_COMPLAINT_SUBMITTED_MGMT",
      createdAt: new Date("2026-12-15T10:00:00.000Z"),
      complaint: baseComplaint,
    });

    expect(email.text).toContain("Block: EBENEZER");
    expect(email.text).toContain("Suggested Department: FACILITY");
    expect(email.html).toContain("Block");
    expect(email.html).toContain("EBENEZER");
    expect(email.html).toContain("Suggested Department");
    expect(email.html).toContain("FACILITY");
    expect(email.html).not.toContain("<script>");
  });

  it("fails safely on unsupported notification types instead of falling back to generic template", () => {
    expect(() =>
      buildNotificationEmail({
        type: "INTERNAL_COMPLAINT_ESCALATED",
        complaint: baseComplaint,
      })
    ).toThrow(/Unsupported notification type: INTERNAL_COMPLAINT_ESCALATED/);

    expect(() =>
      buildNotificationEmail({
        type: "UNEXPECTED_TYPE",
        complaint: baseComplaint,
      })
    ).toThrow(/Unsupported notification type: UNEXPECTED_TYPE/);
  });
});

describe("Task 4B-3B — Notification Worker Dispatch Compatibility", () => {
  beforeEach(async () => {
    await cleanTestDatabase(prisma);
    await seedDepartments();
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  it("dispatches explicit workflow templates and marks unsupported types FAILED without calling sendEmail", async () => {
    const complaint = await prisma.complaint.create({
      data: {
        reference: "PEN-20261215-WKR001",
        trackingTokenHash: TRACKING_TOKEN_SENTINEL,
        guestName: "Adaeze Nwosu",
        roomNumber: "E-204",
        block: "EBENEZER",
        phone: PHONE_SENTINEL,
        email: EMAIL_SENTINEL,
        category: "MAINTENANCE_FACILITIES",
        suggestedDepartmentKey: "FACILITY",
        departmentKey: "FACILITY",
        subject: "Bathroom sink leak",
        description: "Water dripping steadily.",
        status: "ASSIGNED",
      },
    });

    const deptRecipients = resolveDepartmentRecipients("FACILITY");
    await prisma.notification.create({
      data: {
        complaintId: complaint.id,
        type: "INTERNAL_COMPLAINT_ASSIGNED",
        toEmail: deptRecipients.to,
        ccEmails: deptRecipients.cc,
        payload: { departmentKey: "FACILITY", assignedByLabel: "Peniel Management" },
        status: "PENDING",
      },
    });

    const sendEmail = vi.fn().mockResolvedValue({ ok: true, providerMessageId: "re_assigned_1" });
    const processedAssigned = await processNextNotification({ sendEmail });
    expect(processedAssigned.status).toBe("SENT");
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const sentArg = sendEmail.mock.calls[0][0];
    expect(sentArg.to).toBe(deptRecipients.to);
    expect(sentArg.cc).toEqual(deptRecipients.cc);
    expect(sentArg.html).not.toContain(PHONE_SENTINEL);
    expect(sentArg.html).not.toContain(EMAIL_SENTINEL);

    // Unsupported type fails safely inside worker without calling sendEmail
    await prisma.notification.create({
      data: {
        complaintId: complaint.id,
        type: "INTERNAL_COMPLAINT_ESCALATED",
        toEmail: "gm@example.com",
        ccEmails: [],
        status: "PENDING",
      },
    });

    const processedUnsupported = await processNextNotification({ sendEmail });
    expect(processedUnsupported.status).toBe("FAILED");
    expect(processedUnsupported.lastErrorCode).toBe("INVALID_NOTIFICATION_CONTEXT");
    expect(sendEmail).toHaveBeenCalledTimes(1); // Not called for unsupported type
  });
});
