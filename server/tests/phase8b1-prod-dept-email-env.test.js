import { describe, it, expect } from "vitest";
import { parseEnv, REQUIRED_PRODUCTION_DEPT_EMAIL_VARS } from "../src/config/env.js";

const VALID_PROD_DEPT_EMAILS = Object.freeze({
  DEPT_PPCM_EMAIL: "ppcm@peniel.org",
  DEPT_OPERATIONS_EMAIL: "operations@peniel.org",
  DEPT_IT_EMAIL: "it@peniel.org",
  DEPT_SECURITY_EMAIL: "security@peniel.org",
  DEPT_ACCOUNTS_EMAIL: "accounts@peniel.org",
  DEPT_AUDIT_EMAIL: "audit@peniel.org",
  DEPT_FOOD_AND_BEVERAGE_EMAIL: "fb@peniel.org",
  DEPT_LAUNDRY_EMAIL: "laundry@peniel.org",
  DEPT_HOUSEKEEPING_EMAIL: "housekeeping@peniel.org",
  DEPT_FACILITY_EMAIL: "facility@peniel.org",
});

const BASE_ENV = Object.freeze({
  CLIENT_ORIGIN: "https://portal.peniel.org",
  DATABASE_URL: "postgresql://postgres:postgres@localhost:5435/peniel_complaints_test",
  EMAIL_FROM: "Peniel <no-reply@peniel.org>",
  MANAGEMENT_CC_EMAILS: "gm@peniel.org,ops@peniel.org",
});

const VALID_PROD_ENV = Object.freeze({
  ...BASE_ENV,
  NODE_ENV: "production",
  RESEND_API_KEY: "re_test_placeholder_key_not_live",
  JWT_SECRET: "a-strong-production-jwt-secret-value-at-least-32-chars",
  ...VALID_PROD_DEPT_EMAILS,
});

describe("Phase 8B-1 — Production Department Email Configuration Hardening", () => {
  it("accepts production configuration when all 10 canonical DEPT_*_EMAIL variables are valid", () => {
    const parsed = parseEnv(VALID_PROD_ENV);
    expect(parsed.NODE_ENV).toBe("production");
    expect(REQUIRED_PRODUCTION_DEPT_EMAIL_VARS).toHaveLength(10);
    for (const key of REQUIRED_PRODUCTION_DEPT_EMAIL_VARS) {
      expect(parsed[key]).toBe(VALID_PROD_DEPT_EMAILS[key]);
    }
  });

  it("rejects production startup naming each missing canonical DEPT_*_EMAIL variable without exposing secrets", () => {
    for (const missingKey of REQUIRED_PRODUCTION_DEPT_EMAIL_VARS) {
      const envWithoutKey = { ...VALID_PROD_ENV };
      delete envWithoutKey[missingKey];

      let thrown = null;
      try {
        parseEnv(envWithoutKey);
      } catch (err) {
        thrown = err;
      }

      expect(thrown).not.toBeNull();
      expect(thrown.code).toBe("INVALID_ENV");
      expect(thrown.message).toContain(`${missingKey}: ${missingKey} is required in production`);
      // Never leak secrets in validation errors
      expect(thrown.message).not.toContain(VALID_PROD_ENV.RESEND_API_KEY);
      expect(thrown.message).not.toContain(VALID_PROD_ENV.JWT_SECRET);
    }
  });

  it("rejects invalid canonical department email addresses in production and non-production", () => {
    expect(() =>
      parseEnv({
        ...VALID_PROD_ENV,
        DEPT_FACILITY_EMAIL: "not-an-email",
      })
    ).toThrow(/DEPT_FACILITY_EMAIL/);

    expect(() =>
      parseEnv({
        ...BASE_ENV,
        NODE_ENV: "development",
        DEPT_IT_EMAIL: "invalid-address",
      })
    ).toThrow(/DEPT_IT_EMAIL/);
  });

  it("preserves optional department email behaviour in development and test environments", () => {
    const devParsed = parseEnv({ ...BASE_ENV, NODE_ENV: "development" });
    expect(devParsed.NODE_ENV).toBe("development");
    expect(devParsed.DEPT_FACILITY_EMAIL).toBeUndefined();

    const testParsed = parseEnv({ ...BASE_ENV, NODE_ENV: "test" });
    expect(testParsed.NODE_ENV).toBe("test");
    expect(testParsed.DEPT_PPCM_EMAIL).toBeUndefined();
  });

  it("preserves existing production validation for RESEND_API_KEY, JWT_SECRET, and RESEND_TIMEOUT_MS", () => {
    expect(() =>
      parseEnv({ ...VALID_PROD_ENV, RESEND_API_KEY: "" })
    ).toThrow(/RESEND_API_KEY is required in production/);

    expect(() =>
      parseEnv({
        ...VALID_PROD_ENV,
        JWT_SECRET: "dev-only-jwt-secret-change-in-production",
      })
    ).toThrow(/JWT_SECRET must be set to a strong secret in production/);

    expect(() =>
      parseEnv({
        ...VALID_PROD_ENV,
        NOTIFICATION_LEASE_MS: "60000",
        RESEND_TIMEOUT_MS: "60000",
      })
    ).toThrow(/RESEND_TIMEOUT_MS must be strictly less than NOTIFICATION_LEASE_MS/);
  });
});
