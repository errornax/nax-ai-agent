"use client";

import { useEffect, useState } from "react";
import { CSRF_COOKIE_NAME } from "@/modules/auth/cookie-names";
import { ensureBrowserCsrf } from "@/modules/auth/double-submit";

/**
 * Ensures the storefront CSRF cookie exists.
 *
 * Mutations should read the cookie again at send time via `useStorefrontFetch`.
 * The value returned here is only a signal that a cookie has been issued.
 */
export function useCsrfToken(): string | null {
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    void ensureBrowserCsrf(CSRF_COOKIE_NAME, "/api/storefront/csrf").then((value) => {
      if (!cancelled) setToken(value);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return token;
}
