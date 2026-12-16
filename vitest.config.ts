import { defineConfig } from "vitest/config";
import path from "node:path";

/**
 * The URL of the isolated test database.
 *
 * The integration tests must never touch the development database, so the
 * URL is set here rather than inherited from `.env`. The global setup
 * builds this database from the Prisma migrations before the suite runs.
 */
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://nax_test:nax_test_pw@127.0.0.1:5439/nax_test";
const TEST_OTP_HMAC_SECRET =
  process.env.OTP_HMAC_SECRET ?? "a".repeat(64); // 64 hex chars of 'a' for testing

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["./scripts/vitest-global-setup.ts"],
    // The test workers must use the isolated database, not the development
    // one named in `.env`.
    env: {
      DATABASE_URL: TEST_DATABASE_URL,
      DIRECT_URL: TEST_DATABASE_URL,
      OTP_HMAC_SECRET: TEST_OTP_HMAC_SECRET,
    },
    // The integration tests share one database file, so they must not run
    // concurrently with each other.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
