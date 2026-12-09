import { defineConfig } from "vitest/config";
import path from "node:path";

import { assertIsolatedTestDatabaseUrl } from "./src/lib/testing/test-database-guard";

/**
 * PostgreSQL integration tests.
 *
 * This config has no global setup. It does not create a database, delete a
 * file, or run migrations. Loading it without a separate isolated test URL
 * throws, and the tests themselves stay skipped until an owner both supplies
 * that URL and sets NAX_EXECUTE_POSTGRES_INTEGRATION=1.
 *
 * The worker environment points Prisma at that same isolated URL. This does
 * not change the application .env. The guard above still refuses the URL when
 * the process DATABASE_URL or DIRECT_URL already names that database, so the
 * command must pass TEST_DATABASE_URL only.
 */
const testDatabaseUrl = assertIsolatedTestDatabaseUrl(process.env.TEST_DATABASE_URL, {
  databaseUrl: process.env.DATABASE_URL,
  directUrl: process.env.DIRECT_URL,
});

const pooledTestDatabaseUrl = new URL(testDatabaseUrl);
pooledTestDatabaseUrl.searchParams.set("connection_limit", "5");

export default defineConfig({
  test: {
    environment: "node",
    include: ["integration/postgres/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 40_000,
    hookTimeout: 40_000,
    env: {
      TEST_DATABASE_URL: testDatabaseUrl,
      DATABASE_URL: pooledTestDatabaseUrl.toString(),
      DIRECT_URL: pooledTestDatabaseUrl.toString(),
      ...(process.env.TEST_DIRECT_URL ? { TEST_DIRECT_URL: process.env.TEST_DIRECT_URL } : {}),
      NAX_EXECUTE_POSTGRES_INTEGRATION: process.env.NAX_EXECUTE_POSTGRES_INTEGRATION ?? "",
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
