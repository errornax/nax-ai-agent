/**
 * Create the administrator for an isolated end-to-end test database.
 *
 * This is the audit harness's own helper. It does *not* use
 * `scripts/setup-admin.ts`, because that script writes to
 * `.admin-credentials.txt` in the project root and would overwrite the real
 * administrator's credential file (the D-15 defect).
 *
 * Usage:
 *   DATABASE_URL="file:./e2e-test.db" npx tsx .audit-harness/setup-e2e-admin.ts
 */

import { PrismaClient } from "../src/generated/prisma";
import { createTestAdmin } from "../scripts/test-fixtures";

async function main() {
  const prisma = new PrismaClient();

  const id = await createTestAdmin(prisma);
  console.log(`Test administrator created (user ${id}).`);

  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
