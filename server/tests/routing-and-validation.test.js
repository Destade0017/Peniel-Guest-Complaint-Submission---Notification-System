import { describe, it, expect, vi } from "vitest";
import {
  CATEGORIES,
  DEPARTMENTS,
  getPublicCategories,
  resolveRouting,
} from "../src/config/complaint-routing.js";
import { validateComplaintInput } from "../src/validators/complaint.schema.js";
import { generateComplaintReference } from "../src/utils/reference-number.js";
import { submitComplaint } from "../src/services/complaint.service.js";
import { buildComplaintEmail } from "../src/email/complaint-email.template.js";

describe("Department routing & categories (v2.2)", () => {
  const expectedMapping = [
    ["ROOM_CLEANLINESS_HOUSEKEEPING", "HOUSEKEEPING"],
    ["MAINTENANCE_FACILITIES", "FACILITY"],
    ["FOOD_DINING", "FOOD_AND_BEVERAGE"],
    ["LAUNDRY_SERVICES", "LAUNDRY"],
    ["STAFF_CONDUCT_PROFESSIONALISM", "PPCM"],
    ["SECURITY_SAFETY", "SECURITY"],
    ["INTERNET_TECHNOLOGY", "IT"],
    ["BILLING_PAYMENTS", "ACCOUNTS"],
    ["RESERVATIONS_ACCOMMODATION", "OPERATIONS"],
    ["GENERAL_SERVICE_OPERATIONS", "OPERATIONS"],
    ["SUSPECTED_IRREGULARITIES", "AUDIT"],
    ["OTHER_NOT_LISTED", null],
  ];

  it("maps all 12 approved categories to suggested canonical departments and routes submission to Management only", () => {
    expect(CATEGORIES).toHaveLength(12);
    for (const [categoryKey, expectedDept] of expectedMapping) {
      const routing = resolveRouting(categoryKey, {
        managementCc: ["gm@example.com", "ops.director@example.com"],
      });
      expect(routing).not.toBeNull();
      expect(routing.suggestedDepartmentKey).toBe(expectedDept);
      expect(routing.to).toBe("gm@example.com");
      expect(routing.cc).toEqual(["ops.director@example.com"]);
    }
  });

  it("deduplicates Management recipients and preserves primary and remaining CC addresses", () => {
    const routing = resolveRouting("MAINTENANCE_FACILITIES", {
      managementCc: [
        "management@example.com",
        "MANAGEMENT@example.com",
        "gm@example.com",
        "ops@example.com",
      ],
    });
    expect(routing.to).toBe("management@example.com");
    expect(routing.cc).toEqual(["gm@example.com", "ops@example.com"]);
  });

  it("throws when Management recipients are missing or invalid instead of silently dropping notifications", () => {
    expect(() =>
      resolveRouting("MAINTENANCE_FACILITIES", { managementCc: [] })
    ).toThrow(/At least one valid management recipient must be configured/);

    expect(() =>
      resolveRouting("MAINTENANCE_FACILITIES", { managementCc: ["not-an-email"] })
    ).toThrow(/Invalid management email address/);

    expect(() =>
      resolveRouting("MAINTENANCE_FACILITIES", { managementCc: ["   "] })
    ).toThrow(/Invalid management email address/);
  });

  it("returns null for unknown categories", () => {
    expect(resolveRouting("UNKNOWN_CATEGORY")).toBeNull();
    expect(resolveRouting("")).toBeNull();
  });

  it("getPublicCategories exposes only key and label for all 12 categories", () => {
    const list = getPublicCategories();
    expect(list).toHaveLength(12);
    for (const item of list) {
      expect(Object.keys(item).sort()).toEqual(["key", "label"]);
    }
  });
});

describe("Zod complaint input validation", () => {
  const validPayload = {
    guestName: "  Jane   Doe  ",
    roomNumber: " A-12 ",
    block: "ELIM",
    phone: "+234 801 234 5678",
    email: "Jane@Example.com ",
    category: "MAINTENANCE_FACILITIES",
    subject: "Air conditioner is not working",
    description: "The air conditioner in the bedroom does not turn on.",
  };

  it("accepts and normalizes valid Nigerian and international phone numbers", () => {
    const res1 = validateComplaintInput(validPayload);
    expect(res1.success).toBe(true);
    expect(res1.data.guestName).toBe("Jane Doe");
    expect(res1.data.email).toBe("jane@example.com");

    const res2 = validateComplaintInput({ ...validPayload, phone: "08012345678" });
    expect(res2.success).toBe(true);

    const res3 = validateComplaintInput({ ...validPayload, phone: "+44 (20) 7946-0958" });
    expect(res3.success).toBe(true);
  });

  it("rejects missing required fields", () => {
    const res = validateComplaintInput({});
    expect(res.success).toBe(false);
    expect(Object.keys(res.errors)).toEqual(
      expect.arrayContaining([
        "guestName",
        "roomNumber",
        "phone",
        "email",
        "category",
        "subject",
        "description",
      ])
    );
  });

  it("rejects invalid email and invalid phone numbers", () => {
    const badEmail = validateComplaintInput({ ...validPayload, email: "not-an-email" });
    expect(badEmail.success).toBe(false);
    expect(badEmail.errors.email).toBeTruthy();

    const badPhoneLetters = validateComplaintInput({ ...validPayload, phone: "abc1234567" });
    expect(badPhoneLetters.success).toBe(false);
    expect(badPhoneLetters.errors.phone).toBeTruthy();

    const badPhoneShort = validateComplaintInput({ ...validPayload, phone: "12345" });
    expect(badPhoneShort.success).toBe(false);
    expect(badPhoneShort.errors.phone).toBeTruthy();
  });

  it("enforces subject and description length limits and category allowlist", () => {
    const shortSubject = validateComplaintInput({ ...validPayload, subject: "AC" });
    expect(shortSubject.success).toBe(false);
    expect(shortSubject.errors.subject).toBeTruthy();

    const longSubject = validateComplaintInput({ ...validPayload, subject: "a".repeat(151) });
    expect(longSubject.success).toBe(false);
    expect(longSubject.errors.subject).toBeTruthy();

    const shortDesc = validateComplaintInput({ ...validPayload, description: "Too short" });
    expect(shortDesc.success).toBe(false);
    expect(shortDesc.errors.description).toBeTruthy();

    const longDesc = validateComplaintInput({ ...validPayload, description: "a".repeat(3001) });
    expect(longDesc.success).toBe(false);
    expect(longDesc.errors.description).toBeTruthy();

    const badCategory = validateComplaintInput({ ...validPayload, category: "VIP_ESCALATION" });
    expect(badCategory.success).toBe(false);
    expect(badCategory.errors.category).toBeTruthy();
  });
});

describe("Reference generator & collision retry", () => {
  it("generates PEN-YYYYMMDD-XXXXXX format", () => {
    const ref = generateComplaintReference();
    expect(ref).toMatch(/^PEN-\d{8}-[A-F0-9]{6}$/);
  });

  it("retries on unique reference collision and succeeds", async () => {
    const generator = vi
      .fn()
      .mockReturnValueOnce("PEN-20261210-AAAAAA")
      .mockReturnValueOnce("PEN-20261210-BBBBBB");

    const collisionError = Object.assign(new Error("Unique constraint failed"), {
      code: "P2002",
      meta: { target: ["reference"] },
    });

    const persist = vi
      .fn()
      .mockRejectedValueOnce(collisionError)
      .mockResolvedValueOnce({
        complaint: { id: "c1", reference: "PEN-20261210-BBBBBB" },
        notification: { id: "n1" },
      });

    const result = await submitComplaint(
      {
        guestName: "Jane Doe",
        roomNumber: "A-12",
        block: "ELIM",
        phone: "+2348012345678",
        email: "jane@example.com",
        category: "MAINTENANCE_FACILITIES",
        subject: "Air conditioner is not working",
        description: "The air conditioner in the bedroom does not turn on.",
      },
      { referenceGenerator: generator, persist }
    );

    expect(result.reference).toBe("PEN-20261210-BBBBBB");
    expect(persist).toHaveBeenCalledTimes(2);
  });
});

describe("Complaint email template", () => {
  it("formats subject, Africa/Lagos timestamp, escapes HTML, and includes plain text", () => {
    const email = buildComplaintEmail({
      reference: "PEN-20261210-K7M4Q2",
      createdAt: new Date("2026-12-10T10:00:00.000Z"),
      guestName: "Jane <script>alert(1)</script> Doe",
      roomNumber: "A-12",
      phone: "+2348012345678",
      email: "jane@example.com",
      category: "MAINTENANCE_ELECTRICAL",
      subject: "AC <b>broken</b>",
      description: "Line 1\n<img src=x onerror=alert(1)>",
    });

    expect(email.subject).toBe(
      "New Guest Complaint PEN-20261210-K7M4Q2 — Maintenance / Electrical"
    );
    // 10:00 UTC is 11:00 in Africa/Lagos (WAT, UTC+1)
    expect(email.text).toContain("11:00:00");
    expect(email.text).toContain("Africa/Lagos");
    expect(email.html).toContain("Africa/Lagos");
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).not.toContain("<img ");
    expect(email.text).toContain("PEN-20261210-K7M4Q2");
    expect(email.text).toContain("A-12");
  });
});
