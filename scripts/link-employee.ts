/**
 * Link an administrator account to an employee record.
 *
 * Actions in the workflow — approvals, purchases, inspections, deliveries —
 * are attributed to the `Employee` who performs them, because the employee is
 * the person in the workflow. An administrator account that is not linked to
 * an employee cannot have its actions attributed, so the approvals it makes
 * cannot be recorded.
 *
 * This script links an existing administrator to an existing employee. It
 * never creates, deletes or modifies a password.
 *
 * Usage:
 *   npx tsx scripts/link-employee.ts --email=admin@nexus.ai --role=ceo
 */

import { PrismaClient } from "../src/generated/prisma";

const prisma = new PrismaClient();

async function main() {
  const args = process.argv.slice(2);

  const emailArg = args.find((arg) => arg.startsWith("--email="))?.split("=")[1];
  const roleArg = args.find((arg) => arg.startsWith("--role="))?.split("=")[1];

  if (!emailArg || !roleArg) {
    console.error("\n✖ Both --email and --role are required.");
    console.error("   Usage: npx tsx scripts/link-employee.ts --email=admin@nexus.ai --role=ceo\n");
    process.exit(1);
  }

  const email = emailArg.trim().toLowerCase();

  const user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    console.error(`\n✖ No user account with the email ${email}.\n`);
    process.exit(1);
  }

  const employee = await prisma.employee.findFirst({ where: { role: roleArg } });

  if (!employee) {
    console.error(`\n✖ No employee record with the role ${roleArg}.`);
    console.error("   Run `npm run db:seed` first.\n");
    process.exit(1);
  }

  const existing = await prisma.user.findFirst({
    where: { employeeId: employee.id, id: { not: user.id } },
  });

  if (existing) {
    console.error(`\n✖ The employee ${employee.name} is already linked to ${existing.email}.`);
    console.error("   Each employee may be linked to at most one account.\n");
    process.exit(1);
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { employeeId: employee.id },
  });

  await prisma.auditLog.create({
    data: {
      entityType: "User",
      entityId: user.id,
      action: "auth.employee_linked",
      actorId: employee.id,
      detail: JSON.stringify({ email, employeeId: employee.id, role: employee.role }),
    },
  });

  console.log(`\n✔ Linked ${email} to the employee ${employee.name} (${employee.role}).\n`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
