import { defineConfig } from "vitest/config";
import path from "node:path";

/**
 * Unit tests that do not open a database.
 *
 * The main Vitest config builds and deletes a SQLite file. These checks
 * must not do that, and they must not use the development database.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: [
      "tests/money.test.ts",
      "tests/procurement.test.ts",
      "tests/reconciliation.test.ts",
      "tests/format-locale.test.ts",
      "tests/test-database-guard.test.ts",
      "tests/postgres-lock.test.ts",
      "tests/financial-integrity.test.ts",
      "tests/audit-integrity.test.ts",
      "tests/price-recheck.test.ts",
      "tests/email-recovery-route.test.ts",
      "tests/public-home.test.ts",
      "tests/order-presence.test.ts",
      "tests/receipt-inspect.test.ts",
      "tests/order-email.test.ts",
      "tests/admin-test-mail.test.ts",
      "tests/report-export.test.ts",
      "tests/subscription-sale.test.ts",
      "tests/sale-access.test.ts",
      "tests/nax-offering.test.ts",
      "tests/environment-isolation.test.ts",
      "tests/rate-limiter.test.ts",
      "tests/storefront.test.ts",
      "tests/order-lifecycle.test.ts",
      "tests/office-travel.test.ts",
    ],
    fileParallelism: false,
    env: {
      DATABASE_URL: "postgresql://placeholder:placeholder@127.0.0.1:5432/nax_unit_test?schema=public",
      DIRECT_URL: "postgresql://placeholder:placeholder@127.0.0.1:5432/nax_unit_test?schema=public",
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
