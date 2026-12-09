/**
 * Route guards.
 *
 * Pages use `requireSession` and `requirePermission`, which redirect.
 * API routes use `enforceApiPermission`, which returns 401 or 403.
 */

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "./session";
import { isSessionRevoked } from "./auth-service";
import {
  isRole,
  permissionsForRole,
  type Permission,
  type Role,
} from "./permissions";

export interface AuthenticatedUser {
  userId: string;
  email: string;
  name: string;
  role: Role;
  sessionId: string;
  permissions: readonly Permission[];
}

export class ApiAuthError extends Error {
  readonly status: 401 | 403;

  constructor(status: 401 | 403, message: string) {
    super(message);
    this.name = "ApiAuthError";
    this.status = status;
  }
}

type AuthResult =
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; reason: "unauthenticated" | "revoked" | "inactive" };

/**
 * Load the current account without deciding how a failure is reported.
 * Pages redirect. API routes return a status code.
 */
async function authenticate(): Promise<AuthResult> {
  const session = await getSession();

  if (!session || !isRole(session.role)) {
    return { ok: false, reason: "unauthenticated" };
  }

  if (await isSessionRevoked(session.sid)) {
    return { ok: false, reason: "revoked" };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.sub },
    select: { id: true, email: true, name: true, active: true },
  });

  if (!user || !user.active) {
    return { ok: false, reason: "inactive" };
  }

  return {
    ok: true,
    user: {
      userId: user.id,
      email: user.email,
      name: user.name,
      role: session.role,
      sessionId: session.sid,
      permissions: permissionsForRole(session.role),
    },
  };
}

function redirectFor(reason: "unauthenticated" | "revoked" | "inactive"): never {
  if (reason === "revoked") redirect("/login?reason=revoked");
  if (reason === "inactive") redirect("/login?reason=inactive");
  redirect("/login");
}

/**
 * Require a valid session on a server component page.
 * Redirects to the login page when the session is missing or invalid.
 */
export async function requireSession(): Promise<AuthenticatedUser> {
  const result = await authenticate();
  if (!result.ok) redirectFor(result.reason);
  return result.user;
}

/**
 * Require a specific permission on a server component page.
 * Redirects to the overview when the permission is missing.
 */
export async function requirePermission(permission: Permission): Promise<AuthenticatedUser> {
  const user = await requireSession();

  if (!user.permissions.includes(permission)) {
    redirect("/dashboard?error=forbidden");
  }

  return user;
}

function apiErrorFor(reason: "unauthenticated" | "revoked" | "inactive"): ApiAuthError {
  if (reason === "revoked") {
    return new ApiAuthError(401, "This session is no longer valid.");
  }
  if (reason === "inactive") {
    return new ApiAuthError(401, "This account cannot be used.");
  }
  return new ApiAuthError(401, "Authentication is required.");
}

/**
 * Require a valid session for an API route.
 * Missing and revoked sessions are 401. They are not redirects.
 */
export async function requireApiSession(): Promise<AuthenticatedUser> {
  const result = await authenticate();
  if (!result.ok) throw apiErrorFor(result.reason);
  return result.user;
}

/**
 * Require a permission for an API route.
 * A signed-in user without the permission receives 403.
 */
export async function requireApiPermission(permission: Permission): Promise<AuthenticatedUser> {
  const user = await requireApiSession();

  if (!user.permissions.includes(permission)) {
    throw new ApiAuthError(403, "You do not have permission to do that.");
  }

  return user;
}

/** Turn an API auth failure into a JSON response. Other errors propagate. */
export async function enforceApiPermission(
  permission: Permission,
): Promise<AuthenticatedUser | Response> {
  try {
    return await requireApiPermission(permission);
  } catch (error) {
    if (error instanceof ApiAuthError) {
      return Response.json(
        { error: error.message },
        { status: error.status, headers: { "Cache-Control": "no-store" } },
      );
    }
    throw error;
  }
}

/**
 * Check a permission for the current session without redirecting.
 * Used by components that render conditionally.
 */
export async function hasPermission(permission: Permission): Promise<boolean> {
  const session = await getSession();
  if (!session || !isRole(session.role)) return false;
  return permissionsForRole(session.role).includes(permission);
}

/** Check several permissions at once — true when any one of them is held. */
export async function hasAnyPermission(permissions: readonly Permission[]): Promise<boolean> {
  const session = await getSession();
  if (!session || !isRole(session.role)) return false;
  const granted = permissionsForRole(session.role);
  return permissions.some((permission) => granted.includes(permission));
}
