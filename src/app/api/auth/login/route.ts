import { z } from "zod";
import { cookies } from "next/headers";
import { login } from "@/modules/auth/auth-service";
import { createSessionToken } from "@/modules/auth/session";
import {
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  csrfCookieOptions,
  sessionCookieOptions,
} from "@/modules/auth/session";
import { generateCsrfToken } from "@/modules/auth/csrf";
import {
  LOGIN_CSRF_COOKIE_NAME,
  generateLoginCsrfToken,
  loginCsrfCookieOptions,
  readLoginCsrfCookie,
  validateLoginCsrf,
} from "@/modules/auth/login-csrf";
import { logger } from "@/lib/logger";

/**
 * Build a `Set-Cookie` header value.
 *
 * The cookie is written directly on the response, rather than through the
 * Next.js cookie store, so that the pre-login token can be issued by a
 * `GET` that has no request-scoped store available.
 */
function serializeCookie(
  name: string,
  value: string,
  options: { path: string; maxAge: number; sameSite: string; httpOnly: boolean; secure: boolean },
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${options.path}`, `Max-Age=${options.maxAge}`];

  if (options.httpOnly) parts.push("HttpOnly");
  if (options.secure) parts.push("Secure");
  parts.push(`SameSite=${options.sameSite === "strict" ? "Strict" : options.sameSite}`);

  return parts.join("; ");
}

export const dynamic = "force-dynamic";

const LoginSchema = z.object({
  email: z.string().min(1, "Email is required.").max(254),
  password: z.string().min(1, "Password is required.").max(200),
});

/** Best-effort client IP, derived from the proxy headers. */
function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}

/**
 * Issue the pre-login CSRF token.
 *
 * The sign-in form needs a token before it can submit. It is issued here, in
 * a readable cookie, and echoed back in the `x-nexus-csrf` header on the
 * sign-in request.
 */
export async function GET(request: Request) {
  // An existing token is reused, so a page refresh does not invalidate the
  // one the form already holds.
  const token = readLoginCsrfCookie(request) ?? generateLoginCsrfToken();

  const response = Response.json(
    { token },
    { headers: { "Cache-Control": "no-store" } },
  );

  // The cookie is readable by script, so the form can echo the token back.
  response.headers.append(
    "Set-Cookie",
    serializeCookie(LOGIN_CSRF_COOKIE_NAME, token, loginCsrfCookieOptions()),
  );

  return response;
}

export async function POST(request: Request) {
  // A sign-in is a top-level navigation, so a cross-site form post can
  // force a visitor into an attacker's session. Both the origin and the
  // double-submit token must be valid before the credentials are even read.
  const csrfValid = validateLoginCsrf(request);

  if (!csrfValid) {
    logger.warn("Login refused: the request failed the CSRF check", {
      origin: request.headers.get("origin"),
      host: request.headers.get("host"),
    });

    return Response.json(
      { error: "Invalid request token. Please reload the page and try again." },
      { status: 403 },
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid request body.", issues: parsed.error.issues.map((i) => i.message) },
      { status: 400 },
    );
  }

  const result = await login({
    email: parsed.data.email,
    password: parsed.data.password,
    ipAddress: clientIp(request),
    userAgent: request.headers.get("user-agent"),
  });

  if (!result.ok) {
    logger.warn("Login failed", { reason: result.reason, email: parsed.data.email });
    return Response.json(
      {
        error: result.message,
        retryAfterSeconds: result.retryAfterSeconds,
      },
      { status: result.reason === "locked" ? 429 : 401 },
    );
  }

  const store = await cookies();

  // Create session token with employeeId for audit attribution
  const tokenWithEmployee = await createSessionToken(result.user, result.employeeId);
  store.set(SESSION_COOKIE_NAME, tokenWithEmployee, sessionCookieOptions());

  // A fresh CSRF token accompanies a new session.
  const csrfToken = generateCsrfToken();
  store.set(CSRF_COOKIE_NAME, csrfToken, csrfCookieOptions());

  return Response.json({
    ok: true,
    expiresIn: result.expiresIn,
    user: {
      name: result.user.name,
      email: result.user.email,
      role: result.user.role,
    },
  });
}
