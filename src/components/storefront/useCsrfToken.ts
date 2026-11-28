"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Fetches and caches the storefront CSRF token.
 *
 * The token is stored in a readable cookie by the server; this helper reads
 * it and returns it for use in the `x-nexus-csrf` header.
 */
export function useCsrfToken(): string | null {
  const [token, setToken] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/storefront/csrf", { credentials: "same-origin" });
      if (!response.ok) return;
      const payload = (await response.json()) as { token?: string };
      if (payload.token) setToken(payload.token);
    } catch {
      // The request will fail loudly at the server if CSRF is required.
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return token;
}
