import { defineConfig } from "vitest/config";
import { assertApprovedTestDatabaseUrl } from "./tests/helpers/test-db-cleanup.js";

const DEFAULT_TEST_DATABASE_URL =
  "postgresql://aj@localhost:5435/peniel_complaints_test?schema=public";

const resolvedTestDatabaseUrl = process.env.TEST_DATABASE_URL || DEFAULT_TEST_DATABASE_URL;
assertApprovedTestDatabaseUrl(
  resolvedTestDatabaseUrl,
  process.env.TEST_DATABASE_URL ? "TEST_DATABASE_URL" : "DEFAULT_TEST_DATABASE_URL"
);

export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false,
    testTimeout: 15000,
    env: {
      NODE_ENV: "test",
      PORT: "5004",
      CLIENT_ORIGIN: "http://localhost:5173",
      DATABASE_URL: resolvedTestDatabaseUrl,
      RESEND_API_KEY: "",
      EMAIL_FROM: "Peniel Guest Support <complaints@example.com>",
      EMAIL_TIMEZONE: "Africa/Lagos",
      MANAGEMENT_CC_EMAILS: "management@example.com",
      JWT_SECRET: "test-jwt-secret-key-for-vitest-suite",
    },
  },
});
