import { describe, it, expect } from "vitest";
import request from "supertest";
import { parseEnv } from "../src/config/env.js";
import { buildAllowedCorsOrigins, createApp } from "../src/app.js";
import { buildTrackingUrl } from "../src/utils/tracking-token.js";
import { buildNotificationEmail } from "../src/email/complaint-email.template.js";

const BASE_ENV = Object.freeze({
  NODE_ENV: "test",
  CLIENT_ORIGIN: "https://guest.peniel.test",
  DATABASE_URL: "postgresql://postgres:postgres@localhost:5435/peniel_complaints_test",
  EMAIL_FROM: "Peniel <no-reply@peniel.test>",
  MANAGEMENT_CC_EMAILS: "management@peniel.test",
});

describe("Phase 10B-5 — Dual-Origin Backend CORS Configuration", () => {
  describe("Environment validation (STAFF_CLIENT_ORIGIN)", () => {
    it("allows omitting optional STAFF_CLIENT_ORIGIN without substituting CLIENT_ORIGIN", () => {
      const parsed = parseEnv(BASE_ENV);
      expect(parsed.CLIENT_ORIGIN).toBe("https://guest.peniel.test");
      expect(parsed.STAFF_CLIENT_ORIGIN).toBeUndefined();

      const origins = buildAllowedCorsOrigins(parsed);
      expect(origins).toEqual(["https://guest.peniel.test"]);
    });

    it("treats empty string STAFF_CLIENT_ORIGIN as omitted", () => {
      const parsed = parseEnv({ ...BASE_ENV, STAFF_CLIENT_ORIGIN: "" });
      expect(parsed.STAFF_CLIENT_ORIGIN).toBeUndefined();
      expect(buildAllowedCorsOrigins(parsed)).toEqual(["https://guest.peniel.test"]);
    });

    it("accepts a valid STAFF_CLIENT_ORIGIN and normalizes trailing slashes in allowlist", () => {
      const parsed = parseEnv({
        ...BASE_ENV,
        CLIENT_ORIGIN: "https://guest.peniel.test/",
        STAFF_CLIENT_ORIGIN: "https://staff.peniel.test/",
      });
      expect(parsed.STAFF_CLIENT_ORIGIN).toBe("https://staff.peniel.test/");
      expect(buildAllowedCorsOrigins(parsed)).toEqual([
        "https://guest.peniel.test",
        "https://staff.peniel.test",
      ]);
    });

    it.each(["not-a-url", "*", "ftp://staff.peniel.test", "javascript:alert(1)"])(
      "rejects invalid STAFF_CLIENT_ORIGIN value %s",
      (invalidOrigin) => {
        let thrown = null;
        try {
          parseEnv({ ...BASE_ENV, STAFF_CLIENT_ORIGIN: invalidOrigin });
        } catch (err) {
          thrown = err;
        }
        expect(thrown).not.toBeNull();
        expect(thrown.code).toBe("INVALID_ENV");
        expect(thrown.message).toContain("STAFF_CLIENT_ORIGIN");
      }
    );
  });

  describe("Dual-origin CORS middleware & OPTIONS preflight", () => {
    const dualOriginApp = createApp({
      allowedOrigins: buildAllowedCorsOrigins(
        parseEnv({
          ...BASE_ENV,
          STAFF_CLIENT_ORIGIN: "https://staff.peniel.test",
        })
      ),
    });

    const singleOriginApp = createApp({
      allowedOrigins: buildAllowedCorsOrigins(parseEnv(BASE_ENV)),
    });

    it("accepts requests from the configured Guest origin", async () => {
      const res = await request(dualOriginApp)
        .get("/api/v1/complaints/categories")
        .set("Origin", "https://guest.peniel.test");

      expect(res.status).toBe(200);
      expect(res.headers["access-control-allow-origin"]).toBe("https://guest.peniel.test");
    });

    it("accepts requests from the configured Staff origin", async () => {
      const res = await request(dualOriginApp)
        .get("/api/v1/complaints/categories")
        .set("Origin", "https://staff.peniel.test");

      expect(res.status).toBe(200);
      expect(res.headers["access-control-allow-origin"]).toBe("https://staff.peniel.test");
    });

    it("rejects unrelated origins without reflecting them or using wildcard *", async () => {
      const res = await request(dualOriginApp)
        .get("/api/v1/complaints/categories")
        .set("Origin", "https://untrusted.example");

      expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    });

    it("preserves single-origin behavior when STAFF_CLIENT_ORIGIN is omitted", async () => {
      const guestRes = await request(singleOriginApp)
        .get("/api/v1/complaints/categories")
        .set("Origin", "https://guest.peniel.test");
      expect(guestRes.headers["access-control-allow-origin"]).toBe("https://guest.peniel.test");

      const staffRes = await request(singleOriginApp)
        .get("/api/v1/complaints/categories")
        .set("Origin", "https://staff.peniel.test");
      expect(staffRes.headers["access-control-allow-origin"]).toBeUndefined();
    });

    it("handles OPTIONS preflight for both approved origins and rejects unrelated origins", async () => {
      const guestPreflight = await request(dualOriginApp)
        .options("/api/v1/complaints")
        .set("Origin", "https://guest.peniel.test")
        .set("Access-Control-Request-Method", "POST")
        .set("Access-Control-Request-Headers", "Content-Type");

      expect(guestPreflight.status).toBe(204);
      expect(guestPreflight.headers["access-control-allow-origin"]).toBe(
        "https://guest.peniel.test"
      );
      expect(guestPreflight.headers["access-control-allow-methods"]).toBe(
        "GET,POST,PATCH,OPTIONS"
      );

      const staffPreflight = await request(dualOriginApp)
        .options("/api/v1/staff/complaints")
        .set("Origin", "https://staff.peniel.test")
        .set("Access-Control-Request-Method", "PATCH")
        .set("Access-Control-Request-Headers", "Authorization, Content-Type");

      expect(staffPreflight.status).toBe(204);
      expect(staffPreflight.headers["access-control-allow-origin"]).toBe(
        "https://staff.peniel.test"
      );
      expect(staffPreflight.headers["access-control-allow-methods"]).toBe(
        "GET,POST,PATCH,OPTIONS"
      );

      const untrustedPreflight = await request(dualOriginApp)
        .options("/api/v1/staff/complaints")
        .set("Origin", "https://evil.example")
        .set("Access-Control-Request-Method", "POST");

      expect(untrustedPreflight.headers["access-control-allow-origin"]).toBeUndefined();
    });
  });

  describe("Guest tracking URL preservation", () => {
    it("constructs tracking URLs and guest confirmation emails strictly from CLIENT_ORIGIN", () => {
      const token = "sample-token-abc123";
      const url = buildTrackingUrl(token);
      expect(url).toContain("/track?token=sample-token-abc123");
      expect(url.startsWith("http://localhost:5173/track?token=")).toBe(true);

      const email = buildNotificationEmail({
        type: "GUEST_CONFIRMATION",
        complaint: {
          reference: "PEN-20261217-TEST01",
          guestName: "Ada Guest",
          roomNumber: "204",
          block: "ELIM",
          category: "HOUSEKEEPING",
          subject: "Test issue",
          createdAt: "2026-12-17T08:00:00.000Z",
        },
        payload: { trackingUrl: url },
      });
      expect(email.text).toContain("http://localhost:5173/track?token=sample-token-abc123");
      expect(email.html).toContain("http://localhost:5173/track?token=sample-token-abc123");
    });
  });
});
