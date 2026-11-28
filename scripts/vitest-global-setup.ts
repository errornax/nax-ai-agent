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
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { PrismaClient } from "../src/generated/prisma";
import { createTestAdmin } from "./test-fixtures";

export const TEST_DATABASE_URL = "file:./integration-test.db";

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

export default async function setup() {
  // Start from a clean file, so the suite is repeatable.
  if (existsSync(DB_PATH)) {
    rmSync(DB_PATH);
  }

  // Build the schema from the migrations — the same path a deployment uses.
  run(localBin("prisma"), ["migrate", "deploy"], { DATABASE_URL: TEST_DATABASE_URL });

  // Seed the company roster, the supplier and the catalogue.
  run(localBin("tsx"), ["prisma/seed.ts"], { DATABASE_URL: TEST_DATABASE_URL });
  run(localBin("tsx"), ["prisma/seed-storefront.ts"], { DATABASE_URL: TEST_DATABASE_URL });

  // The login CSRF tests need a real account to log in with.
  const prisma = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  await createTestAdmin(prisma);
  await prisma.$disconnect();

  // Record the URL, so the setup script and the tests agree on it.
  writeFileSync(join(ROOT, ".test-database-url"), TEST_DATABASE_URL, "utf8");
}
