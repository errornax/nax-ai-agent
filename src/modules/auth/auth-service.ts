/**
 * Authentication service.
 *
 * Handles administrator sign-in, sign-out and session lifecycle. Every
 * authentication event — success, failure, logout — writes an audit record,
 * as required by the milestone brief.
 */

import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";
import {
  fakePasswordCompare,
  verifyPassword,
} from "./password";
import {
  checkLoginAllowed,
  clearLoginAttempts,
  recordLoginAttempt,
} from "./login-protection";
import {
  createSessionToken,
  SESSION_MAX_AGE_SECONDS,
  type SessionUser,
} from "./session";
import { isRole, type Role } from "./permissions";

export type LoginFailureReason =
  | "locked"
  | "unknown_email"
  | "invalid_password"
  | "inactive_account";

export interface LoginInput {
  email: string;
  password: string;
  ipAddress: string;
  userAgent?: string | null;
}

export type LoginResult =
  | { ok: true; token: string; sessionId: string; user: SessionUser; expiresIn: number; employeeId?: string | null }
  | { ok: false; reason: LoginFailureReason; message: string; retryAfterSeconds?: number };

/**
 * Attempt an administrator sign-in.
 *
 * The failure message is deliberately generic so that it does not reveal
 * whether an account exists. The specific reason is still recorded in the
 * audit log for the operator.
 */
export async function login(input: LoginInput): Promise<LoginResult> {
  const email = input.email.trim().toLowerCase();

  const allowed = await checkLoginAllowed(email, input.ipAddress);
  if (allowed.locked) {
    await recordLoginAttempt({
      email,
      ipAddress: input.ipAddress,
      success: false,
      userAgent: input.userAgent,
      failureReason: "locked",
    });

    await writeAuditLog({
      entityType: "Auth",
      entityId: email,
      action: "auth.login_blocked",
      detail: { email, ipAddress: input.ipAddress, reason: allowed.reason },
    });

    return {
      ok: false,
      reason: "locked",
      message:
        "Too many failed attempts. Please wait before trying again, or contact the system owner.",
      retryAfterSeconds: allowed.retryAfterSeconds,
    };
  }

  const user = await prisma.user.findUnique({
    where: { email },
    include: { role: true },
  });

  if (!user) {
    // Equalise timing so an unknown email is not distinguishable.
    await fakePasswordCompare(input.password);

    await recordLoginAttempt({
      email,
      ipAddress: input.ipAddress,
      success: false,
      userAgent: input.userAgent,
      failureReason: "unknown_email",
    });

    await writeAuditLog({
      entityType: "Auth",
      entityId: email,
      action: "auth.login_failed",
      detail: { email, ipAddress: input.ipAddress, reason: "unknown_email" },
    });

    return {
      ok: false,
      reason: "unknown_email",
      message: "Invalid email or password.",
    };
  }

  const passwordValid = await verifyPassword(input.password, user.passwordHash);

  if (!passwordValid) {
    await recordLoginAttempt({
      email,
      ipAddress: input.ipAddress,
      success: false,
      userAgent: input.userAgent,
      failureReason: "invalid_password",
    });

    await writeAuditLog({
      entityType: "Auth",
      entityId: user.id,
      action: "auth.login_failed",
      detail: { email, ipAddress: input.ipAddress, reason: "invalid_password" },
    });

    return {
      ok: false,
      reason: "invalid_password",
      message: "Invalid email or password.",
    };
  }

  if (!user.active) {
    await recordLoginAttempt({
      email,
      ipAddress: input.ipAddress,
      success: false,
      userAgent: input.userAgent,
      failureReason: "inactive_account",
    });

    await writeAuditLog({
      entityType: "Auth",
      entityId: user.id,
      action: "auth.login_failed",
      detail: { email, ipAddress: input.ipAddress, reason: "inactive_account" },
    });

    return {
      ok: false,
      reason: "inactive_account",
      message: "This account has been deactivated. Contact the system owner.",
    };
  }

  const role = user.role.name;
  if (!isRole(role)) {
    logger.error("Authenticated user has an unrecognised role", { userId: user.id, role });
    return {
      ok: false,
      reason: "inactive_account",
      message: "This account has been deactivated. Contact the system owner.",
    };
  }

  // Successful sign-in: clear the failure history and issue a session.
  await clearLoginAttempts(email);

  const sessionId = randomUUID();
  const sessionUser: SessionUser = {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: role as Role,
    sessionId,
  };

  const token = await createSessionToken(sessionUser);

  await prisma.session.create({
    data: {
      id: sessionId,
      userId: user.id,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent ?? null,
      expiresAt: new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000),
    },
  });

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  await recordLoginAttempt({
    email,
    ipAddress: input.ipAddress,
    success: true,
    userAgent: input.userAgent,
  });

  await writeAuditLog({
    entityType: "Auth",
    entityId: user.id,
    action: "auth.login",
    actorId: user.employeeId ?? null,
    detail: { email, role, ipAddress: input.ipAddress, sessionId, employeeId: user.employeeId },
  });

  return {
    ok: true,
    token,
    sessionId,
    user: sessionUser,
    expiresIn: SESSION_MAX_AGE_SECONDS,
    employeeId: user.employeeId,
  };
}

/**
 * End a session. The session is marked revoked so the token stops working
 * even though it has not yet expired.
 */
export async function logout(
  sessionId: string | undefined,
  userId?: string,
  employeeId?: string | null,
): Promise<void> {
  if (!sessionId) return;

  await prisma.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: "logout" },
  });

  await writeAuditLog({
    entityType: "Auth",
    entityId: userId ?? sessionId,
    action: "auth.logout",
    actorId: employeeId ?? null,
    detail: { sessionId },
  });
}

/**
 * Check whether a session id has been revoked. Called on every authenticated
 * request so that a revoked session cannot be used until its token expires.
 */
export async function isSessionRevoked(sessionId: string): Promise<boolean> {
  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    select: { revokedAt: true, expiresAt: true },
  });

  if (!session) return true;
  if (session.revokedAt) return true;
  return session.expiresAt.getTime() < Date.now();
}

/** Revoke every active session for a user (used on deactivation). */
export async function revokeAllSessions(userId: string, reason: string): Promise<number> {
  const result = await prisma.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: reason },
  });

  await writeAuditLog({
    entityType: "Auth",
    entityId: userId,
    action: "auth.sessions_revoked",
    detail: { count: result.count, reason },
  });

  return result.count;
}
