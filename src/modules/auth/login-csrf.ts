/**
 * The login CSRF token.
 *
 * Absolute rule 12 in spirit — the login endpoint must not be usable to
 * force a visitor into an attacker-controlled session (a "login CSRF"
 * attack). The defence here has two independent layers:
 *
 *   1. **Origin checking.** A sign-in is a top-level navigation, so the
 *      browser always sends an `Origin` header for the login POST. If the
 *      origin does not match the host, the request is refused. This alone
 *      stops a cross-site login.
 *
 *   2. **Double-submit cookie.** The login page is issued a CSRF token in a
 *      readable cookie, and the sign-in request must echo it in the
 *      `x-nexus-csrf` header. A cross-origin page cannot read the cookie
 *      and therefore cannot construct the header.
 *
 * Both layers must pass. The origin check defends against a request that
 * simply omits the header; the token check defends against a request that
 * forges the origin.
 *
 * A missing `Origin` header is *not* treated as a failure on its own:
 * some privacy tools and proxies strip it. The double-submit token is
 * still required in that case, so the request remains protected.
 *
 * Every function in this module is pure. It reads the request's own cookie
 * header rather than the Next.js cookie store, so the check works the same
 * way inside a route handler, in a test, and behind a proxy that rewrites
 * cookies.
 */

import { randomBytes, timingSafeEqual } from "node:crypto";
import { CSRF_HEADER_NAME } from "./cookie-names";

/**
 * The cookie that carries the pre-login CSRF token.
 *
 * It is deliberately a *different* cookie from the session CSRF token: the
 * session token is rotated on sign-in, and the pre-login token must remain
 * verifiable for the duration of the sign-in request.
 */
export const LOGIN_CSRF_COOKIE_NAME = "nexus_login_csrf";

/** How long a pre-login token stays valid. */
export const LOGIN_CSRF_MAX_AGE_SECONDS = 60 * 60; // 1 hour

export function generateLoginCsrfToken(): string {
  return randomBytes(32).toString("hex");
}

/** Constant-time string comparison that tolerates length mismatches. */
function safeEqual(a: string, b: string): boolean {
  const bufferA = Buffer.from(a, "utf8");
  const bufferB = Buffer.from(b, "utf8");

  if (bufferA.length !== bufferB.length) {
    // Still perform a comparison so the timing does not leak the length.
    timingSafeEqual(bufferA, bufferA);
    return false;
  }

  return timingSafeEqual(bufferA, bufferB);
}

/**
 * The cookie options for the pre-login token.
 *
 * `SameSite=Strict` is what makes the double-submit defence work: a
 * cross-site request will not carry the cookie at all.
 */
export function loginCsrfCookieOptions() {
  return {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge: LOGIN_CSRF_MAX_AGE_SECONDS,
  };
}

/**
 * Whether the request's origin matches the host it was sent to.
 *
 * A request with no `Origin` header returns true — the token check still
 * applies, so the request is not left unprotected.
 */
export function originMatchesHost(request: Request): boolean {
  const origin = request.headers.get("origin");

  if (!origin) return true;

  const host = request.headers.get("host");
  if (!host) return false;

  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * The pre-login token carried by the request's cookie header.
 */
export function readLoginCsrfCookie(request: Request): string | null {
  const header = request.headers.get("cookie") ?? "";

  const match = header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${LOGIN_CSRF_COOKIE_NAME}=`));

  if (!match) return null;

  const value = match.slice(LOGIN_CSRF_COOKIE_NAME.length + 1);

  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Validate a login request's CSRF protection.
 *
 * Returns true when the request may proceed.
 */
export function validateLoginCsrf(request: Request): boolean {
  // Layer 1 — the origin must match the host.
  if (!originMatchesHost(request)) {
    return false;
  }

  // Layer 2 — the double-submit token must match.
  const headerToken = request.headers.get(CSRF_HEADER_NAME);
  if (!headerToken) return false;

  const cookieToken = readLoginCsrfCookie(request);
  if (!cookieToken) return false;

  return safeEqual(headerToken, cookieToken);
}
