import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, it, expect } from "vitest";
import { parseEnv, REQUIRED_PRODUCTION_DEPT_EMAIL_VARS } from "../src/config/env.js";
import {
  CATEGORIES,
  resolveDepartmentRecipients,
  resolveManagementRecipients,
  validateRoutingConfiguration,
} from "../src/config/complaint-routing.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROUTING_MODULE_URL = pathToFileURL(
  path.resolve(__dirname, "../src/config/complaint-routing.js")
).href;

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

function buildCanonicalDepartmentsWithoutHead() {
  return Object.fromEntries(
    REQUIRED_PRODUCTION_DEPT_EMAIL_VARS.map((envVar) => {
      const key = envVar.replace(/^DEPT_/, "").replace(/_EMAIL$/, "");
      return [
        key,
        {
          name: key,
          email: VALID_PROD_DEPT_EMAILS[envVar],
          headEmail: null,
        },
      ];
    })
  );
}

describe("Phase 2B — Optional Department Head Email Startup Validation", () => {
  it("accepts all 10 canonical departments when primary emails are valid and all head emails are absent", () => {
    const parsed = parseEnv(VALID_PROD_ENV);
    const departments = buildCanonicalDepartmentsWithoutHead();

    expect(() =>
      validateRoutingConfiguration(departments, CATEGORIES, parsed.MANAGEMENT_CC_EMAILS)
    ).not.toThrow();

    for (const [key, dept] of Object.entries(departments)) {
      const resolved = resolveDepartmentRecipients(key, { departments });
      expect(resolved.to).toBe(dept.email);
      expect(resolved.cc).toEqual([]);
    }

    expect(
      resolveManagementRecipients({ managementCc: parsed.MANAGEMENT_CC_EMAILS })
    ).toEqual({
      to: "gm@peniel.org",
      cc: ["ops@peniel.org"],
    });
  });

  it("validates optional headEmail values: accepts null, undefined, empty, whitespace, valid; rejects malformed and non-string", () => {
    const baseDepts = buildCanonicalDepartmentsWithoutHead();
    const mgmt = ["gm@peniel.org"];

    for (const accepted of [null, undefined, "", "   ", "head@peniel.org"]) {
      expect(() =>
        validateRoutingConfiguration(
          { ...baseDepts, IT: { ...baseDepts.IT, headEmail: accepted } },
          CATEGORIES,
          mgmt
        )
      ).not.toThrow();
    }

    for (const rejected of ["not-an-email", "bad@", 123, { address: "head@peniel.org" }]) {
      expect(() =>
        validateRoutingConfiguration(
          { ...baseDepts, IT: { ...baseDepts.IT, headEmail: rejected } },
          CATEGORIES,
          mgmt
        )
      ).toThrow(/Invalid department head email for IT/);
    }
  });

  it("continues rejecting missing, null, empty, or malformed required primary department emails", () => {
    const baseDepts = buildCanonicalDepartmentsWithoutHead();
    const mgmt = ["gm@peniel.org"];

    for (const invalidPrimary of [undefined, null, "", "   ", "not-an-email"]) {
      expect(() =>
        validateRoutingConfiguration(
          { ...baseDepts, FACILITY: { ...baseDepts.FACILITY, email: invalidPrimary } },
          CATEGORIES,
          mgmt
        )
      ).toThrow(/Invalid department email for FACILITY/);
    }
  });

  it("enforces parseEnv production rules for optional head emails and required primary emails", () => {
    // Omitted head emails accepted in production
    const parsed = parseEnv(VALID_PROD_ENV);
    expect(parsed.DEPT_IT_HEAD_EMAIL).toBeUndefined();
    expect(parsed.DEPT_FACILITY_HEAD_EMAIL).toBeUndefined();

    // Malformed supplied head email rejected in production
    expect(() =>
      parseEnv({ ...VALID_PROD_ENV, DEPT_IT_HEAD_EMAIL: "bad-head" })
    ).toThrow(/DEPT_IT_HEAD_EMAIL/);

    // Missing required primary department email still rejected in production
    const missingPrimary = { ...VALID_PROD_ENV };
    delete missingPrimary.DEPT_AUDIT_EMAIL;
    expect(() => parseEnv(missingPrimary)).toThrow(/DEPT_AUDIT_EMAIL is required in production/);
  });

  it("preserves Management CC validation and routing behavior", () => {
    const departments = buildCanonicalDepartmentsWithoutHead();

    expect(() => validateRoutingConfiguration(departments, CATEGORIES, [])).toThrow(
      /At least one management recipient must be configured/
    );
    expect(() => validateRoutingConfiguration(departments, CATEGORIES, null)).toThrow(
      /At least one management recipient must be configured/
    );
    expect(() =>
      validateRoutingConfiguration(departments, CATEGORIES, ["not-an-email"])
    ).toThrow(/Invalid management email address/);

    expect(() =>
      validateRoutingConfiguration(departments, CATEGORIES, ["gm@peniel.org", "ops@peniel.org"])
    ).not.toThrow();
    expect(
      resolveManagementRecipients({ managementCc: ["gm@peniel.org", "ops@peniel.org", "gm@peniel.org"] })
    ).toEqual({
      to: "gm@peniel.org",
      cc: ["ops@peniel.org"],
    });
  });

  it("imports complaint-routing.js cleanly under NODE_ENV=production with all 10 head emails omitted", () => {
    const script = `
      const mod = await import(${JSON.stringify(ROUTING_MODULE_URL)});
      const deptSummary = Object.fromEntries(
        Object.entries(mod.CANONICAL_DEPARTMENTS).map(([key, dept]) => [
          key,
          {
            headEmail: dept.headEmail,
            resolved: mod.resolveDepartmentRecipients(key),
          },
        ])
      );
      console.log(JSON.stringify({
        deptSummary,
        management: mod.resolveManagementRecipients(),
      }));
    `;

    const stdout = execFileSync(process.execPath, ["--input-type=module", "-e", script], {
      cwd: os.tmpdir(),
      env: {
        PATH: process.env.PATH,
        ...VALID_PROD_ENV,
      },
      encoding: "utf8",
    }).trim();

    const jsonLine = stdout.split(/\r?\n/).filter((line) => line.startsWith("{")).pop();
    const result = JSON.parse(jsonLine);

    expect(Object.keys(result.deptSummary)).toHaveLength(10);
    for (const envVar of REQUIRED_PRODUCTION_DEPT_EMAIL_VARS) {
      const key = envVar.replace(/^DEPT_/, "").replace(/_EMAIL$/, "");
      expect(result.deptSummary[key].headEmail).toBeNull();
      expect(result.deptSummary[key].resolved.to).toBe(VALID_PROD_DEPT_EMAILS[envVar]);
      expect(result.deptSummary[key].resolved.cc).toEqual([]);
    }
    expect(result.management).toEqual({
      to: "gm@peniel.org",
      cc: ["ops@peniel.org"],
    });
  });
});
