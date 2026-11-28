"use client";

import { useCsrfToken } from "./useCsrfToken";

/**
 * A fetch wrapper for storefront mutations that attaches the CSRF token.
 */
export function useStorefrontFetch() {
  const csrfToken = useCsrfToken();

  return async function storefrontFetch(
    input: string,
    init: RequestInit = {},
  ): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("Content-Type", "application/json");

    if (csrfToken) {
      headers.set("x-nexus-csrf", csrfToken);
    }

    return fetch(input, { ...init, headers, credentials: "same-origin" });
  };
}
