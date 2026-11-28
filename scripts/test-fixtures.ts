/**
 * The test administrator.
 *
 * The login CSRF tests need a real account with a real password to log in
 * with. This creates one in the *test* database only, with a known
 * password.
 *
 * It deliberately does not use `scripts/setup-admin.ts`, because that script
 * writes to `.admin-credentials.txt` in the project root and would overwrite
 * the real administrator's credential file.
 */

import { PrismaClient } from "../src/generated/prisma";
import { hashPassword } from "../src/modules/auth/password";

export const TEST_ADMIN_EMAIL = "admin@test.invalid";
export const TEST_ADMIN_PASSWORD = "TestOnly!Passw0rd-2026";
export const TEST_ADMIN_EMPLOYEE_ID = "emp-ceo";

/**
 * Create the test administrator, and the CEO employee record they act as.
 *
 * Safe to call repeatedly — it is idempotent.
 */
export async function createTestAdmin(prisma: PrismaClient) {
  const role = await prisma.role.upsert({
    where: { name: "SUPER_ADMIN" },
    update: {},
    create: {
      name: "SUPER_ADMIN",
      description: "SUPER_ADMIN role",
      permissions: "",
    },
  });

  const employee = await prisma.employee.upsert({
    where: { id: TEST_ADMIN_EMPLOYEE_ID },
    update: {},
    create: {
      id: TEST_ADMIN_EMPLOYEE_ID,
      name: "Test Administrator",
      role: "ceo",
      title: "Chief Executive Officer",
      avatar: JSON.stringify({
        skin: "#c9a07a",
        hair: "#2f2a26",
        hairStyle: "short",
        suit: "#1f2937",
        shirt: "#f8fafc",
        tie: "#38bdf8",
        accent: "#38bdf8",
        height: 1.82,
        build: "broad",
        glasses: false,
        beard: false,
        accessory: "none",
      }),
      agentStatus: "idle",
    },
  });

  const passwordHash = await hashPassword(TEST_ADMIN_PASSWORD);

  const existing = await prisma.user.findUnique({ where: { email: TEST_ADMIN_EMAIL } });

  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: { passwordHash, roleId: role.id, employeeId: employee.id },
    });
    return existing.id;
  }

  const user = await prisma.user.create({
    data: {
      email: TEST_ADMIN_EMAIL,
      name: "Test Administrator",
      passwordHash,
      roleId: role.id,
      employeeId: employee.id,
    },
  });

  return user.id;
}
