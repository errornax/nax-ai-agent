"use client";

import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from "@/modules/auth/cookie-names";
import { ensureBrowserCsrf, readBrowserCookie } from "@/modules/auth/double-submit";

const SESSION_CSRF_PATH = "/api/auth/csrf";

/**
 * A fetch wrapper for authenticated console mutations.
 *
 * The header is copied from the CSRF cookie at call time. A token captured
 * when the component mounted goes stale after sign-in, sign-out, or a new
 * session in another tab.
 *
 * The mutation itself is sent once. A missing cookie is issued first, with a
 * GET, and that GET is not a retry of a purchase, approval, payment, or delivery.
 */
export function useAdminFetch() {
  return async function adminFetch(input: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);

    const bodyIsFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
    if (!headers.has("Content-Type") && init.body && !bodyIsFormData) {
      headers.set("Content-Type", "application/json");
    }

    if (!headers.has(CSRF_HEADER_NAME)) {
      let token = readBrowserCookie(CSRF_COOKIE_NAME);
      if (!token) {
        await ensureBrowserCsrf(CSRF_COOKIE_NAME, SESSION_CSRF_PATH);
        token = readBrowserCookie(CSRF_COOKIE_NAME);
      }
      if (token) headers.set(CSRF_HEADER_NAME, token);
    }

    return fetch(input, { ...init, headers, credentials: "same-origin" });
  };
}
