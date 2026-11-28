/**
 * Re-aligns the development database's administrator password with the
 * password recorded in the local credential file.
 *
 * The credential file is the single source of truth for the administrator
 * password, so when it is regenerated for another database the development
 * database is brought back into agreement with it. The password is read
 * from the file at runtime and is never printed, logged or passed on a
 * command line.
 */

import { readFileSync } from "node:fs";
import { PrismaClient } from "../src/generated/prisma";
import { hashPassword } from "../src/modules/auth/password";

const prisma = new PrismaClient();

async function main() {
  const text = readFileSync(".admin-credentials.txt", "utf8");
  const email = /Email:\s*(\S+)/.exec(text)?.[1];
  const password = /Password:\s*(\S+)/.exec(text)?.[1];

  if (!email || !password) {
    throw new Error("Could not read the administrator credential.");
  }

  const user = await prisma.user.findFirst({
    where: { email: email.toLowerCase() },
    select: { id: true },
  });

  if (!user) {
    console.log(`No administrator "${email}" exists in this database. Nothing to align.`);
    return;
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(password) },
  });

  console.log(`Administrator password re-aligned with the credential file.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
