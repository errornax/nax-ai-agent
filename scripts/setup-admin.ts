/**
 * Secure initial administrator setup.
 *
 * Run once, from the machine that owns the deployment:
 *
 *   npm run setup:admin
 *
 * The procedure:
 *   1. Refuses to run if an administrator already exists.
 *   2. Generates a cryptographically random password (or accepts one from
 *      the operator) — no password is ever hard-coded in this repository.
 *   3. Prints the password to the console exactly once, so the operator can
 *      store it in a password manager.
 *   4. Hashes it with bcrypt and creates the SUPER_ADMIN user.
 *   5. Writes an audit record of the account creation.
 *
 * The password is written to a file with a timestamped name by default,
 * so repeated runs against different databases don't overwrite credentials.
 */

import { PrismaClient } from "../src/generated/prisma";
import { randomBytes } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { hashPassword, checkPasswordPolicy } from "../src/modules/auth/password";
import { ROLES, type Role } from "../src/modules/auth/permissions";

const prisma = new PrismaClient();

const DEFAULT_EMAIL = "admin@nexus.ai";

/**
 * Generate a timestamped credential filename to avoid overwriting existing
 * credentials when running against different databases.
 */
function credentialFileName(): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  return join(process.cwd(), `.admin-credentials-${timestamp}.txt`);
}

/** Roles that may be created by this script. */
const ASSIGNABLE_ROLES = new Set<Role>(ROLES);

async function main() {
  const args = process.argv.slice(2);

  const emailArg = args.find((arg) => arg.startsWith("--email="))?.split("=")[1];
  const nameArg = args.find((arg) => arg.startsWith("--name="))?.split("=")[1];
  const roleArg = args.find((arg) => arg.startsWith("--role="))?.split("=")[1];
  const passwordArg = args.find((arg) => arg.startsWith("--password="))?.split("=")[1];

  const email = (emailArg ?? DEFAULT_EMAIL).trim().toLowerCase();
  const name = nameArg ?? "Administrator";
  const role = (roleArg ?? "SUPER_ADMIN") as Role;

  if (!ASSIGNABLE_ROLES.has(role)) {
    console.error(`\n✖ Unknown role "${role}".`);
    console.error(`  Valid roles: ${ROLES.join(", ")}\n`);
    process.exit(1);
  }

  // 1. Refuse if any administrator already exists.
  const existingAdmin = await prisma.user.findFirst({
    where: { role: { name: "SUPER_ADMIN" } },
  });

  if (existingAdmin) {
    console.error("\n✖ A SUPER_ADMIN account already exists.");
    console.error(`  Existing account: ${existingAdmin.email}`);
    console.error("  This setup is a one-time procedure. Use the admin console to add users.\n");
    process.exit(1);
  }

  // 2. Resolve the password.
  let password: string;

  if (passwordArg) {
    password = passwordArg;
  } else {
    // Generate a strong password rather than asking the operator to invent
    // one in a shared terminal.
    password = randomBytes(18).toString("base64url");
  }

  if (!password) {
    console.error("\n✖ No password supplied. Aborting.\n");
    process.exit(1);
  }

  const policy = checkPasswordPolicy(password);
  if (!policy.ok) {
    console.error("\n✖ Password does not meet the policy:");
    for (const issue of policy.errors) console.error(`   · ${issue}`);
    console.error("");
    process.exit(1);
  }

  // 3. Create the role if it does not exist.
  const roleRecord = await prisma.role.upsert({
    where: { name: role },
    update: {},
    create: {
      name: role,
      description: `${role} role`,
      permissions: "",
    },
  });

  // 4. Hash and store.
  const passwordHash = await hashPassword(password);

  // The administrator account is linked to the CEO employee record, so that
  // the actions they take are attributed to a real person in the workflow.
  // Without this link, an approval could not be attributed to anyone, and
  // rule 15 requires every financial action to have an explicit authoriser.
  const employee = await prisma.employee.upsert({
    where: { id: "emp-ceo" },
    update: {},
    create: {
      id: "emp-ceo",
      name,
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

  const user = await prisma.user.create({
    data: {
      email,
      name,
      passwordHash,
      roleId: roleRecord.id,
      employeeId: employee.id,
    },
  });

  // 5. Audit the creation.
  await prisma.auditLog.create({
    data: {
      entityType: "User",
      entityId: user.id,
      action: "auth.admin_created",
      detail: JSON.stringify({ email, role, method: "setup_script" }),
    },
  });

  console.log("\n✔ Administrator account created.\n");
  console.log(`  Email    ${email}`);
  console.log(`  Name     ${name}`);
  console.log(`  Role     ${role}`);
  console.log(`  User ID  ${user.id}`);

  // The password is written to a local, git-ignored file rather than to
  // stdout, so it does not end up in shell history or a transcript.
  const credFile = credentialFileName();
  mkdirSync(dirname(credFile), { recursive: true });
  writeFileSync(
    credFile,
    [
      "# NEXUS AI — initial administrator credential",
      "# Read this once, store it in a password manager, then delete this file.",
      "",
      `Email:    ${email}`,
      `Password: ${password}`,
      "",
    ].join("\n"),
    { encoding: "utf8", mode: 0o600 },
  );

  console.log(`\n  The generated password has been written to:`);
  console.log(`    ${credFile}`);
  console.log(
    "\n  Read it once, store it in a password manager, then delete the file.\n",
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
