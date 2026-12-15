import { describe, it, expect, afterAll } from "vitest";
import request from "supertest";
import express from "express";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { parseEnv } from "../src/config/env.js";
import { errorHandler } from "../src/middlewares/errorHandler.js";
import { requestIdMiddleware } from "../src/middlewares/requestId.js";

describe("Phase 1 — Foundation", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe("Environment configuration validation", () => {
    const validBase = {
      NODE_ENV: "development",
      PORT: "5004",
      CLIENT_ORIGIN: "http://localhost:5173",
      DATABASE_URL: "postgresql://aj@localhost:5435/peniel_complaints_test?schema=public",
      RESEND_API_KEY: "",
      EMAIL_FROM: "Peniel Guest Support <complaints@example.com>",
      MANAGEMENT_CC_EMAILS: "manager1@example.com, manager2@example.com, manager1@example.com",
    };

    it("parses valid configuration and deduplicates management CC emails", () => {
      const parsed = parseEnv(validBase);
      expect(parsed.PORT).toBe(5004);
      expect(parsed.EMAIL_TIMEZONE).toBe("Africa/Lagos");
      expect(parsed.MANAGEMENT_CC_EMAILS).toEqual([
        "manager1@example.com",
        "manager2@example.com",
      ]);
    });

    it("rejects missing DATABASE_URL", () => {
      expect(() => parseEnv({ ...validBase, DATABASE_URL: "" })).toThrow(
        /Invalid environment configuration/
      );
    });

    it("rejects invalid CLIENT_ORIGIN URL", () => {
      expect(() => parseEnv({ ...validBase, CLIENT_ORIGIN: "not-a-url" })).toThrow(
        /CLIENT_ORIGIN/
      );
    });

    it("rejects invalid, empty, or whitespace-only MANAGEMENT_CC_EMAILS", () => {
      expect(() => parseEnv({ ...validBase, MANAGEMENT_CC_EMAILS: "bad-email" })).toThrow(
        /MANAGEMENT_CC_EMAILS/
      );
      expect(() => parseEnv({ ...validBase, MANAGEMENT_CC_EMAILS: "" })).toThrow(
        /MANAGEMENT_CC_EMAILS/
      );
      expect(() => parseEnv({ ...validBase, MANAGEMENT_CC_EMAILS: " ,  , " })).toThrow(
        /MANAGEMENT_CC_EMAILS/
      );
    });

    it("requires RESEND_API_KEY in production", () => {
      expect(() =>
        parseEnv({ ...validBase, NODE_ENV: "production", RESEND_API_KEY: "" })
      ).toThrow(/RESEND_API_KEY/);
    });
  });

  describe("Health endpoints & security headers", () => {
    it("GET /health returns 200 with connected database and security headers", async () => {
      const res = await request(app).get("/health");
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("ok");
      expect(res.body.database).toBe("connected");
      expect(res.headers["x-request-id"]).toBeTruthy();
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
    });

    it("GET /api/v1/health returns 200 with connected database", async () => {
      const res = await request(app).get("/api/v1/health");
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("ok");
      expect(res.body.database).toBe("connected");
    });
  });

  describe("Error handling & payload guards", () => {
    it("returns 404 JSON for unknown routes", async () => {
      const res = await request(app).get("/api/v1/does-not-exist");
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ message: "Route not found." });
    });

    it("returns 400 JSON for malformed JSON payloads", async () => {
      const res = await request(app)
        .post("/api/v1/complaints")
        .set("Content-Type", "application/json")
        .send('{"guestName": ');
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ message: "Invalid JSON payload." });
    });

    it("returns 413 JSON when payload exceeds 16kb", async () => {
      const hugePayload = JSON.stringify({ description: "a".repeat(20 * 1024) });
      const res = await request(app)
        .post("/api/v1/complaints")
        .set("Content-Type", "application/json")
        .send(hugePayload);
      expect(res.status).toBe(413);
      expect(res.body).toEqual({ message: "Request body is too large." });
    });

    it("returns safe 500 JSON without exposing internal error messages", async () => {
      const testApp = express();
      testApp.use(requestIdMiddleware);
      testApp.get("/boom", async () => {
        throw new Error("postgresql://secret:password@host/db failed");
      });
      testApp.use(errorHandler);

      const res = await request(testApp).get("/boom");
      expect(res.status).toBe(500);
      expect(res.body).toEqual({
        message: "Something went wrong. Please try again.",
      });
      expect(JSON.stringify(res.body)).not.toContain("secret");
      expect(JSON.stringify(res.body)).not.toContain("postgresql");
    });
  });
});
