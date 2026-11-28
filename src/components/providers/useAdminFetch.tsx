"use client";

import { useEffect, useState } from "react";
import { CSRF_HEADER_NAME } from "@/modules/auth/cookie-names";

/**
 * A fetch wrapper for authenticated console mutations.
 *
 * Reads the CSRF token from the readable cookie and echoes it in the header,
 * so mutating requests pass the double-submit check.
 */
export function useAdminFetch() {
  const [csrfToken, setCsrfToken] = useState<string | null>(null);

  useEffect(() => {
    const match = document.cookie
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith("nexus_csrf="));

    if (match) {
      setCsrfToken(decodeURIComponent(match.slice("nexus_csrf=".length)));
    }
  }, []);

  return async function adminFetch(
    input: string,
    init: RequestInit = {},
  ): Promise<Response> {
    const headers = new Headers(init.headers);

    if (!headers.has("Content-Type") && init.body) {
      headers.set("Content-Type", "application/json");
    }

    if (csrfToken) {
      headers.set(CSRF_HEADER_NAME, csrfToken);
    }

    return fetch(input, { ...init, headers, credentials: "same-origin" });
  };
}
