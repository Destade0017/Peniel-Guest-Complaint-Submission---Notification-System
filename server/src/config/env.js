import dotenv from "dotenv";
import { z } from "zod";

if (process.env.NODE_ENV !== "test") {
  dotenv.config();
}

const emailListSchema = z
  .string()
  .min(1, "MANAGEMENT_CC_EMAILS must contain at least one email address")
  .transform((value) =>
    [
      ...new Set(
        value
          .split(",")
          .map((item) => item.trim().toLowerCase())
          .filter(Boolean)
      ),
    ]
  )
  .pipe(
    z
      .array(z.string().email("Each management CC recipient must be a valid email address"))
      .min(1, "MANAGEMENT_CC_EMAILS must contain at least one valid email address")
  );

const optionalEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email()
  .optional();

export const REQUIRED_PRODUCTION_DEPT_EMAIL_VARS = Object.freeze([
  "DEPT_PPCM_EMAIL",
  "DEPT_OPERATIONS_EMAIL",
  "DEPT_IT_EMAIL",
  "DEPT_SECURITY_EMAIL",
  "DEPT_ACCOUNTS_EMAIL",
  "DEPT_AUDIT_EMAIL",
  "DEPT_FOOD_AND_BEVERAGE_EMAIL",
  "DEPT_LAUNDRY_EMAIL",
  "DEPT_HOUSEKEEPING_EMAIL",
  "DEPT_FACILITY_EMAIL",
]);

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    CLIENT_ORIGIN: z.string().trim().url("CLIENT_ORIGIN must be a valid URL"),
    STAFF_CLIENT_ORIGIN: z
      .string()
      .trim()
      .url("STAFF_CLIENT_ORIGIN must be a valid URL")
      .refine(
        (val) => {
          try {
            const parsed = new URL(val);
            return parsed.protocol === "http:" || parsed.protocol === "https:";
          } catch {
            return false;
          }
        },
        { message: "STAFF_CLIENT_ORIGIN must use http or https protocol" }
      )
      .optional(),
    DATABASE_URL: z.string().trim().min(1, "DATABASE_URL is required"),
    RESEND_API_KEY: z.string().trim().optional().default(""),
    EMAIL_FROM: z.string().trim().min(1, "EMAIL_FROM is required"),
    EMAIL_TIMEZONE: z
      .string()
      .trim()
      .min(1)
      .default("Africa/Lagos")
      .refine(
        (tz) => {
          try {
            Intl.DateTimeFormat("en-GB", { timeZone: tz });
            return true;
          } catch {
            return false;
          }
        },
        { message: "EMAIL_TIMEZONE must be a valid IANA timezone (e.g. Africa/Lagos)" }
      ),
    MANAGEMENT_CC_EMAILS: emailListSchema,
    WORKER_POLL_INTERVAL_MS: z.coerce.number().int().min(1000).max(300000).default(10000),
    NOTIFICATION_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
    NOTIFICATION_LEASE_MS: z.coerce.number().int().min(10000).max(600000).default(60000),
    RESEND_TIMEOUT_MS: z.coerce.number().int().min(1000).max(599999).default(15000),
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(15 * 60 * 1000),
    RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).default(10),
    JWT_SECRET: z
      .string()
      .trim()
      .min(16, "JWT_SECRET must be at least 16 characters")
      .default("dev-only-jwt-secret-change-in-production"),
    JWT_EXPIRES_IN: z.string().trim().min(1).default("12h"),
    AUTH_MAX_FAILED_LOGINS: z.coerce.number().int().min(1).max(20).default(5),
    AUTH_LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
    TRACKING_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(90),

    // Optional per-department overrides (fall back to .example placeholders in non-production)
    DEPT_PPCM_EMAIL: optionalEmailSchema,
    DEPT_PPCM_HEAD_EMAIL: optionalEmailSchema,
    DEPT_IT_EMAIL: optionalEmailSchema,
    DEPT_IT_HEAD_EMAIL: optionalEmailSchema,
    DEPT_ACCOUNTS_EMAIL: optionalEmailSchema,
    DEPT_ACCOUNTS_HEAD_EMAIL: optionalEmailSchema,
    DEPT_AUDIT_EMAIL: optionalEmailSchema,
    DEPT_AUDIT_HEAD_EMAIL: optionalEmailSchema,
    DEPT_FOOD_AND_BEVERAGE_EMAIL: optionalEmailSchema,
    DEPT_FOOD_AND_BEVERAGE_HEAD_EMAIL: optionalEmailSchema,
    DEPT_LAUNDRY_EMAIL: optionalEmailSchema,
    DEPT_LAUNDRY_HEAD_EMAIL: optionalEmailSchema,
    DEPT_FACILITY_EMAIL: optionalEmailSchema,
    DEPT_FACILITY_HEAD_EMAIL: optionalEmailSchema,
    DEPT_MAINTENANCE_EMAIL: optionalEmailSchema,
    DEPT_MAINTENANCE_HEAD_EMAIL: optionalEmailSchema,
    DEPT_HOUSEKEEPING_EMAIL: optionalEmailSchema,
    DEPT_HOUSEKEEPING_HEAD_EMAIL: optionalEmailSchema,
    DEPT_RESERVATIONS_EMAIL: optionalEmailSchema,
    DEPT_RESERVATIONS_HEAD_EMAIL: optionalEmailSchema,
    DEPT_FINANCE_EMAIL: optionalEmailSchema,
    DEPT_FINANCE_HEAD_EMAIL: optionalEmailSchema,
    DEPT_OPERATIONS_EMAIL: optionalEmailSchema,
    DEPT_OPERATIONS_HEAD_EMAIL: optionalEmailSchema,
    DEPT_SECURITY_EMAIL: optionalEmailSchema,
    DEPT_SECURITY_HEAD_EMAIL: optionalEmailSchema,
    DEPT_FACILITIES_EMAIL: optionalEmailSchema,
    DEPT_FACILITIES_HEAD_EMAIL: optionalEmailSchema,
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production" && !data.RESEND_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["RESEND_API_KEY"],
        message: "RESEND_API_KEY is required in production",
      });
    }
    if (
      data.NODE_ENV === "production" &&
      data.JWT_SECRET === "dev-only-jwt-secret-change-in-production"
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_SECRET"],
        message: "JWT_SECRET must be set to a strong secret in production",
      });
    }
    if (data.NODE_ENV === "production") {
      for (const envVarName of REQUIRED_PRODUCTION_DEPT_EMAIL_VARS) {
        if (!data[envVarName]) {
          ctx.addIssue({
            code: "custom",
            path: [envVarName],
            message: `${envVarName} is required in production`,
          });
        }
      }
    }
    if (data.RESEND_TIMEOUT_MS >= data.NOTIFICATION_LEASE_MS) {
      ctx.addIssue({
        code: "custom",
        path: ["RESEND_TIMEOUT_MS"],
        message: "RESEND_TIMEOUT_MS must be strictly less than NOTIFICATION_LEASE_MS",
      });
    }
  });

/**
 * Parse and validate an environment variable map without mutating globals.
 * Exported separately so unit tests can verify invalid configuration handling.
 */
export function parseEnv(rawEnv) {
  const cleaned = Object.fromEntries(
    Object.entries(rawEnv).map(([key, value]) => [key, value === "" ? undefined : value])
  );
  // Preserve explicit empty RESEND_API_KEY handling via default
  if (rawEnv.RESEND_API_KEY === "") {
    cleaned.RESEND_API_KEY = "";
  }

  const result = envSchema.safeParse(cleaned);

  if (!result.success) {
    const details = result.error.issues.map(
      (issue) => `${issue.path.join(".") || "env"}: ${issue.message}`
    );
    const error = new Error(`Invalid environment configuration:\n- ${details.join("\n- ")}`);
    error.code = "INVALID_ENV";
    error.issues = details;
    throw error;
  }

  return Object.freeze(result.data);
}

export const env = parseEnv(process.env);
