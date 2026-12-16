/**
 * Resolving the acting identity.
 *
 * An authenticated session identifies a `User`. Some records — approvals,
 * purchases, deliveries — are attributed to the `Employee` who performs the
 * work, because the employee is the person in the workflow.
 *
 * These helpers bridge the two, and refuse to attribute an action to a
 * non-existent identity. An action with no attributable actor is never
 * recorded, because rule 15 requires every financial action to have an
 * explicit authorization.
 */

import { prisma } from "@/lib/prisma";

/**
 * The employee id for an authenticated user, if the user has one.
 * Returns null when the user is not linked to an employee.
 */
export async function resolveEmployeeId(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { employeeId: true },
  });

  return user?.employeeId ?? null;
}

/**
 * The employee id for an authenticated user, throwing when there is none.
 */
export async function requireEmployeeId(userId: string): Promise<string> {
  const employeeId = await resolveEmployeeId(userId);

  if (!employeeId) {
    throw new Error(
      "This account is not linked to an employee record, so its actions cannot be attributed.",
    );
  }

  return employeeId;
}

/**
 * The employee role for an authenticated user.
 * Returns null when the user has no employee record.
 */
export async function resolveEmployeeRole(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { employeeId: true },
  });

  if (!user?.employeeId) return null;

  const employee = await prisma.employee.findUnique({
    where: { id: user.employeeId },
    select: { role: true },
  });

  return employee?.role ?? null;
}
