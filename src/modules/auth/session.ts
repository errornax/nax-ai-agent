/**
 * Session management.
 *
 * Sessions are stateless signed JWTs carried in an httpOnly, SameSite=Strict
 * cookie. The signing secret lives in the environment and is never exposed to
 * the client. A session id is embedded in the token so that it can be
 * revoked server-side by recording it in the audit trail.
 */

import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { cookies } from "next/headers";
import type { Role } from "./permissions";
import {
  SESSION_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  SESSION_HEADER_NAME,
  CSRF_HEADER_NAME,
} from "./cookie-names";

export {
  SESSION_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  SESSION_HEADER_NAME,
  CSRF_HEADER_NAME,
} from "./cookie-names";

/** Session lifetime. Short by design for an administrative console. */
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 8; // 8 hours

/** Idle timeout: the session expires if unused for this long. */
export const SESSION_IDLE_SECONDS = 60 * 30; // 30 minutes

export interface SessionUser {
  userId: string;
  email: string;
  name: string;
  role: Role;
  sessionId: string;
}

export interface SessionPayload extends JWTPayload {
  sub: string;
  email: string;
  name: string;
  role: Role;
  sid: string;
  /** Timestamp of the last activity, used for idle expiry. */
  lastSeen: number;
  /** Employee ID linked to this session, for audit attribution. */
  employeeId?: string | null;
}

/**
 * Resolve the signing secret.
 *
 * In development a stable development-only fallback is derived so that restarts
 * do not invalidate sessions. In production the secret is required and the
 * process refuses to start without it.
 */
function getSecret(): Uint8Array {
  const secret = process.env.SESSION_SECRET;

  if (!secret || secret.length < 32) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "SESSION_SECRET is required in production and must be at least 32 characters long.",
      );
    }

    // Development-only fallback. Never used in production.
    return new TextEncoder().encode(
      "nexus-development-only-session-secret-not-for-production-use",
    );
  }

  return new TextEncoder().encode(secret);
}

export async function createSessionToken(user: SessionUser, employeeId?: string | null): Promise<string> {
  const now = Math.floor(Date.now() / 1000);

  return new SignJWT({
    email: user.email,
    name: user.name,
    role: user.role,
    sid: user.sessionId,
    lastSeen: now,
    employeeId: employeeId ?? null,
  } satisfies Omit<SessionPayload, "sub" | "iat" | "exp">)
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(user.userId)
    .setIssuedAt(now)
    .setIssuer("nexus-ai-corporation")
    .setAudience("nexus-admin")
    .setExpirationTime(now + SESSION_MAX_AGE_SECONDS)
    .sign(getSecret());
}

export type VerifyResult =
  | { ok: true; payload: SessionPayload }
  | { ok: false; reason: "missing" | "invalid" | "expired" | "idle" };

/**
 * Verify a session token.
 *
 * Enforces both the absolute expiry and the idle timeout. A token that is
 * still cryptographically valid but has been idle too long is rejected, which
 * is what closes abandoned sessions.
 */
export async function verifySessionToken(token: string | undefined | null): Promise<VerifyResult> {
  if (!token) return { ok: false, reason: "missing" };

  try {
    const { payload } = await jwtVerify(token, getSecret(), {
      issuer: "nexus-ai-corporation",
      audience: "nexus-admin",
      algorithms: ["HS256"],
    });

    const now = Math.floor(Date.now() / 1000);
    const lastSeen = typeof payload.lastSeen === "number" ? payload.lastSeen : 0;

    if (now - lastSeen > SESSION_IDLE_SECONDS) {
      return { ok: false, reason: "idle" };
    }

    return { ok: true, payload: payload as SessionPayload };
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "TokenExpiredError") return { ok: false, reason: "expired" };
    return { ok: false, reason: "invalid" };
  }
}

/** Read the session cookie and verify it. */
export async function getSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  const result = await verifySessionToken(token);
  return result.ok ? result.payload : null;
}

/** Read the session from a request's cookie header (for route handlers). */
export function readSessionToken(request: Request): string | null {
  const header = request.headers.get("cookie") ?? "";
  const match = header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`));
  return match ? decodeURIComponent(match.slice(SESSION_COOKIE_NAME.length + 1)) : null;
}

/**
 * Cookie attributes for the session cookie.
 *
 * `secure` is enabled in production. `sameSite: "strict"` blocks the session
 * cookie from being sent on cross-site requests, which is the primary
 * CSRF defence for this application.
 */
export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

/**
 * The CSRF cookie is deliberately readable by JavaScript: the client reads it
 * and echoes it in a header, and the server compares the two.
 */
export function csrfCookieOptions() {
  return {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}
