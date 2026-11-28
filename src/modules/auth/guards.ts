/**
 * Route guards.
 *
 * `requireSession` and `requirePermission` are the only sanctioned ways to
 * reach a protected route. They return a typed result rather than throwing,
 * so callers can render a redirect or a 403 as appropriate.
 */

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession, type SessionPayload } from "./session";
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

/**
 * Require a valid session on a server component page.
 * Redirects to the login page when the session is missing or invalid.
 */
export async function requireSession(): Promise<AuthenticatedUser> {
  const session = await getSession();

  if (!session || !isRole(session.role)) {
    redirect("/login");
  }

  if (await isSessionRevoked(session.sid)) {
    redirect("/login?reason=revoked");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.sub },
    select: { id: true, email: true, name: true, active: true, role: { select: { name: true } } },
  });

  if (!user || !user.active) {
    redirect("/login?reason=inactive");
  }

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: session.role,
    sessionId: session.sid,
    permissions: permissionsForRole(session.role),
  };
}

/**
 * Require a specific permission on a server component page.
 * Redirects to the overview when the permission is missing.
 */
export async function requirePermission(permission: Permission): Promise<AuthenticatedUser> {
  const user = await requireSession();

  if (!user.permissions.includes(permission)) {
    redirect("/?error=forbidden");
  }

  return user;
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
