/**
 * Login attempt protection.
 *
 * A failed attempt is recorded against both the email and the source IP.
 * Limits are enforced per-key so that one attacker cannot lock out an
 * administrator by hammering their account, and one account cannot be
 * brute-forced from many addresses.
 */

import { prisma } from "@/lib/prisma";

/** Failed attempts allowed per email within the window. */
export const MAX_ATTEMPTS_PER_ACCOUNT = 5;

/** Failed attempts allowed per IP within the window. */
export const MAX_ATTEMPTS_PER_IP = 20;

/** The counting window. */
export const ATTEMPT_WINDOW_MINUTES = 15;

/** How long a lockout lasts. */
export const LOCKOUT_MINUTES = 15;

export interface AttemptStatus {
  locked: boolean;
  remaining: number;
  retryAfterSeconds: number;
  reason: "account" | "ip" | null;
}

async function countRecentFailures(
  where: { email?: string; ipAddress?: string },
): Promise<{ count: number; lastAttemptAt: Date | null }> {
  const since = new Date(Date.now() - ATTEMPT_WINDOW_MINUTES * 60 * 1000);

  const entries = await prisma.loginAttempt.findMany({
    where: {
      ...where,
      success: false,
      createdAt: { gte: since },
    },
    orderBy: { createdAt: "desc" },
    take: 1,
  });

  const count = await prisma.loginAttempt.count({
    where: {
      ...where,
      success: false,
      createdAt: { gte: since },
    },
  });

  return { count, lastAttemptAt: entries[0]?.createdAt ?? null };
}

/**
 * Check whether an attempt is currently allowed.
 * Returns the number of remaining attempts and any lockout reason.
 */
export async function checkLoginAllowed(email: string, ipAddress: string): Promise<AttemptStatus> {
  const account = await countRecentFailures({ email: email.toLowerCase() });
  const ip = await countRecentFailures({ ipAddress });

  if (account.count >= MAX_ATTEMPTS_PER_ACCOUNT) {
    return {
      locked: true,
      remaining: 0,
      retryAfterSeconds: retryAfter(account.lastAttemptAt),
      reason: "account",
    };
  }

  if (ip.count >= MAX_ATTEMPTS_PER_IP) {
    return {
      locked: true,
      remaining: 0,
      retryAfterSeconds: retryAfter(ip.lastAttemptAt),
      reason: "ip",
    };
  }

  const remaining = Math.max(0, MAX_ATTEMPTS_PER_ACCOUNT - account.count);

  return { locked: false, remaining, retryAfterSeconds: 0, reason: null };
}

function retryAfter(lastAttemptAt: Date | null): number {
  if (!lastAttemptAt) return 0;
  const elapsed = Date.now() - lastAttemptAt.getTime();
  const remainingMs = LOCKOUT_MINUTES * 60 * 1000 - elapsed;
  return Math.max(0, Math.ceil(remainingMs / 1000));
}

/** Record the outcome of a login attempt. */
export async function recordLoginAttempt(input: {
  email: string;
  ipAddress: string;
  success: boolean;
  userAgent?: string | null;
  failureReason?: string | null;
}): Promise<void> {
  await prisma.loginAttempt.create({
    data: {
      email: input.email.toLowerCase(),
      ipAddress: input.ipAddress,
      success: input.success,
      userAgent: input.userAgent ?? null,
      failureReason: input.failureReason ?? null,
    },
  });
}

/** Clear the failure history for an account after a successful login. */
export async function clearLoginAttempts(email: string): Promise<void> {
  await prisma.loginAttempt.deleteMany({
    where: { email: email.toLowerCase(), success: false },
  });
}
