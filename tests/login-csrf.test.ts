/**
 * Integration tests for the login CSRF fix (D-02).
 *
 * Before the fix, `POST /api/auth/login` accepted a login from any origin:
 * an attacker could post the victim's credentials from their own site, or
 * log the victim into the attacker's account.
 *
 * The fix adds two layers to the login route:
 *
 *   1. The `Origin` header must match the `Host` the request was sent to.
 *   2. A double-submit token: the cookie issued by `GET /api/auth/login`
 *      must be echoed back in the `x-nexus-csrf` header.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

/**
 * The login route sets the session cookie through the Next.js cookie
 * store, which needs a request scope. The tests drive the handler
 * directly, so the store is replaced with a small in-memory stand-in that
 * records what the route would have set.
 */
const setCookies: Array<{ name: string; value: string; options: Record<string, unknown> }> = [];

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const found = setCookies.find((entry) => entry.name === name);
      return found ? { name, value: found.value } : undefined;
    },
    set: (name: string, value: string, options: Record<string, unknown>) => {
      const existing = setCookies.findIndex((entry) => entry.name === name);
      const entry = { name, value, options };
      if (existing >= 0) setCookies[existing] = entry;
      else setCookies.push(entry);
    },
    delete: (name: string) => {
      const index = setCookies.findIndex((entry) => entry.name === name);
      if (index >= 0) setCookies.splice(index, 1);
    },
  }),
}));

const { GET, POST } = await import("@/app/api/auth/login/route");
import { CSRF_HEADER_NAME } from "@/modules/auth/cookie-names";
import { LOGIN_CSRF_COOKIE_NAME } from "@/modules/auth/login-csrf";
import { TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD } from "../scripts/test-fixtures";

const ORIGIN = "http://localhost:3000";
const HOST = "localhost:3000";

/** The administrator account created in the test database by the setup. */
const ADMIN_EMAIL = TEST_ADMIN_EMAIL;
const ADMIN_PASSWORD = TEST_ADMIN_PASSWORD;

interface LoginResult {
  status: number;
  body: any;
  setCookie: string | null;
}

async function callLogin(options: {
  origin?: string | null;
  host?: string;
  csrfHeader?: string | null;
  cookie?: string | null;
  email?: string;
  password?: string;
}): Promise<LoginResult> {
  const headers = new Headers();
  const host = options.host ?? HOST;

  if (options.origin !== null) headers.set("origin", options.origin ?? ORIGIN);
  headers.set("host", host);

  if (options.csrfHeader) headers.set(CSRF_HEADER_NAME, options.csrfHeader);

  const request = new NextRequest("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers,
    body: JSON.stringify({
      email: options.email ?? ADMIN_EMAIL,
      password: options.password ?? ADMIN_PASSWORD,
    }),
  });

  if (options.cookie) {
    request.headers.set("cookie", options.cookie);
  }

  const response = await POST(request);
  const text = await response.text();

  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }

  return {
    status: response.status,
    body,
    setCookie: response.headers.get("set-cookie"),
  };
}

describe("login CSRF protection (D-02)", () => {
  beforeEach(() => {
    // Each test starts with no cookies set, so a leftover session from an
    // earlier test cannot make a failed sign-in look successful.
    setCookies.length = 0;
  });

  it("issues a CSRF token cookie from the pre-login GET", async () => {
    const response = await GET(new NextRequest("http://localhost:3000/api/auth/login"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(typeof body.token).toBe("string");
    expect(body.token.length).toBeGreaterThan(16);

    // The cookie must be readable by the browser, so it is not httpOnly.
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(LOGIN_CSRF_COOKIE_NAME);
    expect(cookie).not.toMatch(/HttpOnly/i);

    // And it must not travel to another site.
    expect(cookie).toMatch(/SameSite=Strict/i);
  });

  it("rejects a login with no CSRF token at all", async () => {
    const result = await callLogin({ csrfHeader: null, cookie: null });

    expect(result.status).toBe(403);
    expect(result.body.error).toBeDefined();
  });

  it("rejects a login whose header token does not match the cookie", async () => {
    const result = await callLogin({
      csrfHeader: "a-token-that-does-not-match",
      cookie: `${LOGIN_CSRF_COOKIE_NAME}=a-different-token`,
    });

    expect(result.status).toBe(403);
  });

  it("rejects a login with a matching token but a cross-origin Origin", async () => {
    // Fetch a real token, then attempt the login from another site.
    const issued = await GET(new NextRequest("http://localhost:3000/api/auth/login"));
    const body = await issued.json();
    const cookie = issued.headers.get("set-cookie") ?? "";
    const cookieValue = cookie.split(";")[0]!;

    const result = await callLogin({
      origin: "https://evil.example.com",
      csrfHeader: body.token,
      cookie: cookieValue,
    });

    expect(result.status).toBe(403);
  });

  it("rejects a login whose Origin host differs from the Host header", async () => {
    const issued = await GET(new NextRequest("http://localhost:3000/api/auth/login"));
    const body = await issued.json();
    const cookie = issued.headers.get("set-cookie") ?? "";
    const cookieValue = cookie.split(";")[0]!;

    const result = await callLogin({
      origin: "http://attacker.test",
      host: HOST,
      csrfHeader: body.token,
      cookie: cookieValue,
    });

    expect(result.status).toBe(403);
  });

  it("accepts a legitimate same-origin login with a valid token", async () => {
    const issued = await GET(new NextRequest("http://localhost:3000/api/auth/login"));
    const body = await issued.json();
    const cookie = issued.headers.get("set-cookie") ?? "";
    const cookieValue = cookie.split(";")[0]!;

    const result = await callLogin({
      origin: ORIGIN,
      csrfHeader: body.token,
      cookie: cookieValue,
    });

    expect(result.status).toBe(200);
    expect(result.body.error).toBeUndefined();

    // A session cookie must have been issued.
    const session = setCookies.find((entry) => entry.name === "nexus_session");
    expect(session).toBeDefined();
  });

  it("still refuses bad credentials on a CSRF-valid request", async () => {
    const issued = await GET(new NextRequest("http://localhost:3000/api/auth/login"));
    const body = await issued.json();
    const cookie = issued.headers.get("set-cookie") ?? "";
    const cookieValue = cookie.split(";")[0]!;

    const result = await callLogin({
      origin: ORIGIN,
      csrfHeader: body.token,
      cookie: cookieValue,
      email: ADMIN_EMAIL,
      password: "definitely-not-the-password",
    });

    expect(result.status).toBeGreaterThanOrEqual(400);
    expect(setCookies.find((entry) => entry.name === "nexus_session")).toBeUndefined();
  });

  it("does not weaken the session cookie protections", async () => {
    const issued = await GET(new NextRequest("http://localhost:3000/api/auth/login"));
    const body = await issued.json();
    const cookie = issued.headers.get("set-cookie") ?? "";
    const cookieValue = cookie.split(";")[0]!;

    const result = await callLogin({
      origin: ORIGIN,
      csrfHeader: body.token,
      cookie: cookieValue,
    });

    const session = setCookies.find((entry) => entry.name === "nexus_session");
    expect(session).toBeDefined();

    // The session cookie keeps its strict same-site policy.
    expect(session!.options.sameSite).toBe("strict");

    // And it is not readable by client-side script.
    expect(session!.options.httpOnly).toBe(true);
  });
});
