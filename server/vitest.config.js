import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false,
    testTimeout: 15000,
    env: {
      NODE_ENV: "test",
      PORT: "5004",
      CLIENT_ORIGIN: "http://localhost:5173",
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ||
        "postgresql://aj@localhost:5435/peniel_complaints_test?schema=public",
      RESEND_API_KEY: "",
      EMAIL_FROM: "Peniel Guest Support <complaints@example.com>",
      EMAIL_TIMEZONE: "Africa/Lagos",
      MANAGEMENT_CC_EMAILS: "management@example.com",
      JWT_SECRET: "test-jwt-secret-key-for-vitest-suite",
    },
  },
});
