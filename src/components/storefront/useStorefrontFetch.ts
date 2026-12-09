"use client";

import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from "@/modules/auth/cookie-names";
import { ensureBrowserCsrf, readBrowserCookie } from "@/modules/auth/double-submit";

const STOREFRONT_CSRF_PATH = "/api/storefront/csrf";

/**
 * A fetch wrapper for storefront mutations that attaches the CSRF token.
 *
 * The token is read from the cookie immediately before the request. The
 * mutation is not repeated if the token is refused.
 */
export function useStorefrontFetch() {
  return async function storefrontFetch(input: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    const bodyIsFormData = typeof FormData !== "undefined" && init.body instanceof FormData;

    if (!headers.has("Content-Type") && init.body && !bodyIsFormData) {
      headers.set("Content-Type", "application/json");
    }

    if (!headers.has(CSRF_HEADER_NAME)) {
      let token = readBrowserCookie(CSRF_COOKIE_NAME);
      if (!token) {
        await ensureBrowserCsrf(CSRF_COOKIE_NAME, STOREFRONT_CSRF_PATH);
        token = readBrowserCookie(CSRF_COOKIE_NAME);
      }
      if (token) headers.set(CSRF_HEADER_NAME, token);
    }

    return fetch(input, { ...init, headers, credentials: "same-origin" });
  };
}
