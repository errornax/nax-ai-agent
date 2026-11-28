/**
 * The integration test database.
 *
 * The integration tests need a real database, and they must never touch the
 * development one. This script creates an isolated SQLite file from the
 * Prisma migrations and seeds the minimum the tests need.
 *
 * Run it before the integration suite:
 *
 *   npx tsx scripts/setup-test-db.ts
 *
 * The database path is written to `.test-database-url` so the tests and the
 * setup script agree on it.
 */

import { execFileSync } from "node:child_process";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { PrismaClient } from "../src/generated/prisma";

const ROOT = process.cwd();
const DB_PATH = join(ROOT, "prisma", "integration-test.db");
const URL = `file:./integration-test.db`;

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
  const isWindowsShim = bin.endsWith(".cmd");

  execFileSync(bin, args, {
    cwd: ROOT,
    stdio: "inherit",
    // A `.cmd` shim needs the shell to be resolved; a real binary does not.
    shell: isWindowsShim,
    env: { ...process.env, ...env },
  });
}

async function main() {
  console.log("Setting up the isolated integration test database...");

  // Start from a clean file, so the suite is repeatable.
  if (existsSync(DB_PATH)) {
    rmSync(DB_PATH);
    console.log("  removed the previous test database");
  }

  // Build the schema from the migrations — the same path a deployment uses.
  run(localBin("prisma"), ["migrate", "deploy"], { DATABASE_URL: URL });

  // Seed the company roster and the supplier the tests need.
  run(localBin("tsx"), ["prisma/seed.ts"], { DATABASE_URL: URL });

  // Seed the catalogue, so there is a product to order.
  run(localBin("tsx"), ["prisma/seed-storefront.ts"], { DATABASE_URL: URL });

  // The tests act as the CEO. The seed creates the roster but not the
  // administrator account, so the employee record is confirmed here.
  const prisma = new PrismaClient({ datasources: { db: { url: URL } } });
  const ceo = await prisma.employee.findFirst({ where: { role: "ceo" } });
  if (!ceo) {
    throw new Error("The seed did not create the CEO employee.");
  }
  await prisma.$disconnect();

  // Record the URL so the test suite picks it up.
  writeFileSync(join(ROOT, ".test-database-url"), URL, "utf8");
  console.log(`  test database ready at ${DB_PATH}`);
  console.log("  url written to .test-database-url");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
