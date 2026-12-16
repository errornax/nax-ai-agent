/**
 * CSRF protection.
 *
 * The defence is a double-submit cookie: a random token is stored in a
 * readable cookie and must be echoed back in a request header. Because the
 * session cookie is SameSite=Strict, a cross-site attacker cannot cause the
 * browser to attach it, and even if they could they cannot read the CSRF
 * cookie in order to construct a valid header.
 */

import { randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from "./session";
import { readCookieValue } from "./double-submit";

export function generateCsrfToken(): string {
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
 * Validate the CSRF token on a mutating request.
 * Returns true when the request is safe (no token required) or valid.
 */
export async function validateCsrf(request: Request): Promise<boolean> {
  const method = request.method.toUpperCase();

  // Safe methods do not require a token.
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  const headerToken = request.headers.get(CSRF_HEADER_NAME);

  if (!headerToken) {
    // Fall back to a cookie for form submissions, which cannot set headers.
    const store = await cookies();
    const formToken = store.get(CSRF_COOKIE_NAME)?.value;
    if (!formToken) return false;

    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    if (origin && host) {
      try {
        if (new URL(origin).host !== host) return false;
      } catch {
        return false;
      }
    }

    // Double-submit: the cookie value must match a token echoed in the
    // request body (hidden form field). Here we only have the cookie, so
    // the form must have forwarded it via the header path above. Refuse
    // the fallback rather than comparing the token to itself.
    return false;
  }

  const store = await cookies();
  const cookieToken = store.get(CSRF_COOKIE_NAME)?.value;

  if (!cookieToken) return false;

  return safeEqual(headerToken, cookieToken);
}

/**
 * Validate the CSRF token from an explicit cookie/header pair, used by route
 * handlers where the cookie store may not reflect the incoming request.
 */
export function validateCsrfPair(headerToken: string | null, cookieToken: string | undefined): boolean {
  if (!headerToken || !cookieToken) return false;
  return safeEqual(headerToken, cookieToken);
}

/** Extract the CSRF token from a request's cookie header. */
export function readCsrfCookie(request: Request): string | null {
  return readCookieValue(request.headers.get("cookie") ?? "", CSRF_COOKIE_NAME);
}
