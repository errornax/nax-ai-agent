/**
 * CSRF lifecycle.
 *
 * The sign-in form used to remember the token from a JSON response. A second
 * in-flight issue (another tab, or the development double render) can replace
 * the cookie afterwards. The header must be the cookie the browser will send.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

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

const { GET: getLogin, POST: postLogin } = await import("@/app/api/auth/login/route");
const { GET: getSessionCsrf } = await import("@/app/api/auth/csrf/route");

import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME, LOGIN_CSRF_COOKIE_NAME } from "@/modules/auth/cookie-names";
import { readCookieValue, selectDoubleSubmitToken } from "@/modules/auth/double-submit";
import { validateCsrfPair } from "@/modules/auth/csrf";
import { TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD } from "../scripts/test-fixtures";

const ORIGIN = "http://localhost:3000";
const HOST = "localhost:3000";
const TOKEN_ERROR = "Invalid request token. Please reload the page and try again.";

interface LoginResult {
  status: number;
  body: { ok?: boolean; error?: string; token?: string };
}

function cookiePair(setCookieHeader: string | null): string {
  return (setCookieHeader ?? "").split(";")[0] ?? "";
}

async function issueLoginCsrf(): Promise<{ token: string; cookie: string; cacheControl: string | null }> {
  const response = await getLogin(new NextRequest("http://localhost:3000/api/auth/login"));
  const body = (await response.json()) as { token: string };
  return {
    token: body.token,
    cookie: cookiePair(response.headers.get("set-cookie")),
    cacheControl: response.headers.get("cache-control"),
  };
}

async function callLogin(options: {
  csrfHeader?: string | null;
  cookie?: string | null;
  acceptLanguage?: string;
  email?: string;
  password?: string;
}): Promise<LoginResult> {
  const headers = new Headers();
  headers.set("origin", ORIGIN);
  headers.set("host", HOST);
  if (options.acceptLanguage) headers.set("accept-language", options.acceptLanguage);
  if (options.csrfHeader) headers.set(CSRF_HEADER_NAME, options.csrfHeader);
  if (options.cookie) headers.set("cookie", options.cookie);

  const request = new NextRequest("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers,
    body: JSON.stringify({
      email: options.email ?? TEST_ADMIN_EMAIL,
      password: options.password ?? TEST_ADMIN_PASSWORD,
    }),
  });

  const response = await postLogin(request);
  const body = (await response.json()) as LoginResult["body"];
  return { status: response.status, body };
}

describe("CSRF token selection", () => {
  it("echoes the cookie a later tab stored, not an earlier JSON token", () => {
    const firstResponse = "a".repeat(64);
    const laterCookie = "b".repeat(64);

    expect(selectDoubleSubmitToken(laterCookie, firstResponse)).toBe(laterCookie);
  });

  it("does not invent a header when the cookie is missing or expired", () => {
    expect(selectDoubleSubmitToken(null, "remembered-from-the-page")).toBeNull();
    expect(selectDoubleSubmitToken(undefined, "remembered-from-the-page")).toBeNull();
  });

  it("decodes the cookie the same way for the login cookie and the session cookie", () => {
    const header = `${LOGIN_CSRF_COOKIE_NAME}=abc%2Fdef; ${CSRF_COOKIE_NAME}=fedcba`;

    expect(readCookieValue(header, LOGIN_CSRF_COOKIE_NAME)).toBe("abc/def");
    expect(readCookieValue(header, CSRF_COOKIE_NAME)).toBe("fedcba");
  });

  it("copies the live cookie onto POST, PUT, PATCH and DELETE", () => {
    const token = "c".repeat(64);
    const cookieHeader = `${CSRF_COOKIE_NAME}=${token}`;

    for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
      const headers = new Headers();
      const tokenToSend = selectDoubleSubmitToken(
        readCookieValue(cookieHeader, CSRF_COOKIE_NAME),
        "stale-token-from-the-first-render",
      );
      if (tokenToSend) headers.set(CSRF_HEADER_NAME, tokenToSend);

      const request = new Request("http://localhost:3000/api/example", { method, headers });
      expect(request.headers.get(CSRF_HEADER_NAME)).toBe(token);
    }
  });
});

describe("login CSRF lifecycle", () => {
  beforeEach(() => {
    setCookies.length = 0;
  });

  it("rejects a missing token", async () => {
    const result = await callLogin({ csrfHeader: null, cookie: null });

    expect(result.status).toBe(403);
    expect(result.body.error).toBe(TOKEN_ERROR);
  });

  it("rejects an incorrect token", async () => {
    const result = await callLogin({
      csrfHeader: "header-token",
      cookie: `${LOGIN_CSRF_COOKIE_NAME}=cookie-token`,
    });

    expect(result.status).toBe(403);
    expect(result.body.error).toBe(TOKEN_ERROR);
  });

  it("rejects an expired cookie and accepts a freshly issued pair", async () => {
    const expired = await callLogin({
      csrfHeader: "d".repeat(64),
      cookie: null,
    });

    expect(expired.status).toBe(403);
    expect(expired.body.error).toBe(TOKEN_ERROR);

    const issued = await issueLoginCsrf();
    expect(issued.cacheControl).toBe("no-store");

    const form = await callLogin({
      csrfHeader: issued.token,
      cookie: issued.cookie,
    });

    expect(form.status).toBe(200);
    expect(form.body.ok).toBe(true);
    expect(form.body.error).toBeUndefined();
  });

  it("keeps two concurrent issues distinct and requires the cookie that was stored", async () => {
    const [first, second] = await Promise.all([issueLoginCsrf(), issueLoginCsrf()]);

    expect(first.token).not.toBe(second.token);

    const stale = await callLogin({
      csrfHeader: first.token,
      cookie: `${LOGIN_CSRF_COOKIE_NAME}=${second.token}`,
    });
    expect(stale.status).toBe(403);
    expect(stale.body.error).toBe(TOKEN_ERROR);

    const current = selectDoubleSubmitToken(second.token, first.token);
    const fresh = await callLogin({
      csrfHeader: current,
      cookie: `${LOGIN_CSRF_COOKIE_NAME}=${second.token}`,
    });
    expect(fresh.status).toBe(200);
  });

  it("rotates the session token on a new sign-in for both locales", async () => {
    const issued = await issueLoginCsrf();

    const english = await callLogin({
      csrfHeader: issued.token,
      cookie: issued.cookie,
      acceptLanguage: "en",
    });
    expect(english.status).toBe(200);

    const firstCsrf = setCookies.find((entry) => entry.name === CSRF_COOKIE_NAME);
    expect(firstCsrf?.value).toBeTruthy();
    expect(firstCsrf?.value).not.toBe(issued.token);

    const arabic = await callLogin({
      csrfHeader: issued.token,
      cookie: issued.cookie,
      acceptLanguage: "ar",
    });
    expect(arabic.status).toBe(200);

    const renewed = setCookies.find((entry) => entry.name === CSRF_COOKIE_NAME);
    expect(renewed?.value).toBeTruthy();
    expect(renewed?.value).not.toBe(firstCsrf?.value);
    expect(selectDoubleSubmitToken(renewed?.value, firstCsrf?.value)).toBe(renewed?.value);
    expect(validateCsrfPair(renewed!.value, renewed!.value)).toBe(true);
    expect(validateCsrfPair(firstCsrf!.value, renewed!.value)).toBe(false);
  });
});

describe("session CSRF renewal", () => {
  beforeEach(() => {
    setCookies.length = 0;
  });

  it("does not issue a token without a session, and does not return the token in the body", async () => {
    const response = await getSessionCsrf(new NextRequest("http://localhost:3000/api/auth/csrf"));
    const body = (await response.json()) as { ok?: boolean; token?: string; error?: string };

    expect(response.status).toBe(401);
    expect(body.token).toBeUndefined();
    expect(setCookies.find((entry) => entry.name === CSRF_COOKIE_NAME)).toBeUndefined();
  });

  it("reuses a live session token and replaces one that is no longer on the request", async () => {
    const issued = await issueLoginCsrf();
    const signedIn = await callLogin({
      csrfHeader: issued.token,
      cookie: issued.cookie,
    });
    expect(signedIn.status).toBe(200);

    const current = setCookies.find((entry) => entry.name === CSRF_COOKIE_NAME);
    expect(current?.value).toBeTruthy();

    const reuse = await getSessionCsrf(
      new NextRequest("http://localhost:3000/api/auth/csrf", {
        headers: { cookie: `${CSRF_COOKIE_NAME}=${current!.value}` },
      }),
    );
    const reuseBody = (await reuse.json()) as { ok?: boolean; token?: string };

    expect(reuse.status).toBe(200);
    expect(reuseBody.ok).toBe(true);
    expect(reuseBody.token).toBeUndefined();
    expect(setCookies.find((entry) => entry.name === CSRF_COOKIE_NAME)?.value).toBe(current!.value);

    const previous = current!.value;
    const index = setCookies.findIndex((entry) => entry.name === CSRF_COOKIE_NAME);
    setCookies.splice(index, 1);

    const renewed = await getSessionCsrf(new NextRequest("http://localhost:3000/api/auth/csrf"));
    const renewedBody = (await renewed.json()) as { ok?: boolean; token?: string };
    const replacement = setCookies.find((entry) => entry.name === CSRF_COOKIE_NAME);

    expect(renewed.status).toBe(200);
    expect(renewedBody.token).toBeUndefined();
    expect(replacement?.value).toBeTruthy();
    expect(replacement?.value).not.toBe(previous);
    expect(replacement?.options.httpOnly).toBe(false);
    expect(replacement?.options.sameSite).toBe("strict");
    expect(replacement?.options.path).toBe("/");
    expect(validateCsrfPair(replacement!.value, replacement!.value)).toBe(true);
    expect(validateCsrfPair(previous, replacement!.value)).toBe(false);
  });
});
