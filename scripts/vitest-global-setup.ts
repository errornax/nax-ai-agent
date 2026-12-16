/**
 * The Vitest global setup.
 *
 * The integration tests need a real database. This setup builds one from the
 * Prisma migrations — in a separate file, so the development database is
 * never touched — and seeds the minimum the suite needs.
 *
 * The URL is also written into the Vitest config's `test.env`, because a
 * global setup runs in its own process and its environment variables do not
 * reach the test workers.
 */

import { execFileSync } from "node:child_process";
import { existsSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { PrismaClient } from "../src/generated/prisma";
import { createTestAdmin } from "./test-fixtures";

// Isolated local PostgreSQL test database (Docker container nexus-test-pg).
// Allow override via env var; default is the local-only test container.
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://nax_test:nax_test_pw@127.0.0.1:5439/nax_test";
export const TEST_DIRECT_URL = TEST_DATABASE_URL;

const ROOT = process.cwd();
const DB_PATH = join(ROOT, "prisma", "integration-test.db");

/**
 * The local CLI entry point for a package.
 *
 * On Windows the binaries are `.cmd` shims, which cannot be executed
 * directly, so they are run through the shell there. On every other
 * platform the binary is invoked directly.
 */
function localBin(name: string): string {
  const suffix = process.platform === "win32" ? ".cmd" : "";
  return join(ROOT, "node_modules", ".bin", `${name}${suffix}`);
}

function run(bin: string, args: string[], env: Record<string, string>) {
  execFileSync(bin, args, {
    cwd: ROOT,
    stdio: "pipe",
    // A `.cmd` shim needs the shell to be resolved; a real binary does not.
    shell: bin.endsWith(".cmd"),
    env: { ...process.env, ...env },
  });
}

/**
 * Reject any database URL that is not a local SQLite file. This guards
 * against accidentally running the test setup against a remote (production)
 * database. The check is applied to the resolved URL, not just the constant,
 * so a stray `.env` cannot redirect the suite.
 */
function assertIsolatedDatabaseUrl(url: string): void {
  // Only the explicitly approved local test database is allowed.
  const allowed = "postgresql://nax_test:nax_test_pw@127.0.0.1:5439/nax_test";
  if (url !== allowed) {
    throw new Error(
      `Refusing to run test setup against unapproved database URL: ${url}. ` +
        "Only the isolated local test database on 127.0.0.1:5439/nax_test is permitted."
    );
  }
  if (/neon|aws|azure|supabase|prod/i.test(url)) {
    throw new Error(`Refusing to run test setup against remote database URL: ${url}.`);
  }
}

export default async function setup() {
  // Hard guard: never allow the test setup to touch a remote database.
  assertIsolatedDatabaseUrl(TEST_DATABASE_URL);
  assertIsolatedDatabaseUrl(TEST_DIRECT_URL);

  // Prisma CLI auto-loads .env (Neon Production credentials). To prevent
  // this, the test environment overrides DATABASE_URL and DIRECT_URL via
  // explicit env vars passed to the subprocess. The fail-closed guard above
  // ensures only the local test URL is accepted. The .env file is NOT moved
  // or renamed during test execution.
  // Rebuild the schema from migrations against the isolated local database.
  run(localBin("prisma"), ["migrate", "deploy", "--schema", "prisma/schema.prisma"], {
    DATABASE_URL: TEST_DATABASE_URL,
    DIRECT_URL: TEST_DIRECT_URL,
    PRISMA_DISABLE_TELEMETRY: "true",
  });

  // Seed the company roster, the supplier and the catalogue.
  run(localBin("tsx"), ["prisma/seed.ts"], { DATABASE_URL: TEST_DATABASE_URL });
  run(localBin("tsx"), ["prisma/seed-storefront.ts"], { DATABASE_URL: TEST_DATABASE_URL });

  // The login CSRF tests need a real account to log in with.
  const prisma = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  await createTestAdmin(prisma);
  await prisma.$disconnect();

  writeFileSync(join(ROOT, ".test-database-url"), TEST_DATABASE_URL, "utf8");
}
