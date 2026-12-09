/**
 * The company owner.
 *
 * SUPER_ADMIN is an administrator role. It is not ownership.
 * The owner is the single User.id named by the server environment
 * variable OWNER_USER_ID. Callers pass the user id already taken from
 * the authenticated session. This module never reads a request body,
 * a query string, or a client-controlled cookie.
 */

import { prisma } from "@/lib/prisma";

export const OWNER_USER_ID_ENV = "OWNER_USER_ID";

export type OwnerFailureCode = "missing" | "ambiguous" | "denied";

export class OwnerIdentityError extends Error {
  readonly code: OwnerFailureCode;

  constructor(code: OwnerFailureCode, message: string) {
    super(message);
    this.name = "OwnerIdentityError";
    this.code = code;
  }
}

export type OwnerConfiguration =
  | { status: "missing" }
  | { status: "ambiguous" }
  | { status: "configured"; userId: string };

/**
 * Read the configured owner id.
 *
 * A blank value is missing. More than one id is ambiguous. Both fail closed.
 */
export function readOwnerConfiguration(env: NodeJS.ProcessEnv = process.env): OwnerConfiguration {
  const raw = env[OWNER_USER_ID_ENV];
  if (typeof raw !== "string") return { status: "missing" };

  const tokens = raw
    .split(/[\s,]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0);

  if (tokens.length === 0) return { status: "missing" };
  if (tokens.length > 1) return { status: "ambiguous" };
  return { status: "configured", userId: tokens[0] };
}

/**
 * Confirm that the authenticated user is the configured owner.
 *
 * The comparison uses the database User.id. An email address and an
 * employee link are not consulted.
 */
export async function resolveOwner(authenticatedUserId: string): Promise<{ userId: string }> {
  const configuration = readOwnerConfiguration();

  if (configuration.status === "missing") {
    throw new OwnerIdentityError("missing", "The company owner is not configured.");
  }
  if (configuration.status === "ambiguous") {
    throw new OwnerIdentityError("ambiguous", "The company owner configuration is ambiguous.");
  }
  if (authenticatedUserId !== configuration.userId) {
    throw new OwnerIdentityError("denied", "This account is not the company owner.");
  }

  const owner = await prisma.user.findUnique({
    where: { id: configuration.userId },
    select: { id: true, active: true },
  });

  if (!owner || !owner.active) {
    throw new OwnerIdentityError("missing", "The configured company owner cannot be resolved.");
  }

  return { userId: owner.id };
}
