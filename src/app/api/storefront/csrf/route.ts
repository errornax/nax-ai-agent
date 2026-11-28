import { cookies } from "next/headers";
import { CSRF_COOKIE_NAME, csrfCookieOptions } from "@/modules/auth/session";
import { generateCsrfToken } from "@/modules/auth/csrf";

export const dynamic = "force-dynamic";

/**
 * Issues a CSRF token for storefront (unauthenticated) customers.
 *
 * The storefront has no session, so it relies purely on the double-submit
 * cookie defence: the token is issued here, echoed in a header on mutating
 * requests, and compared server-side.
 */
export async function GET() {
  const store = await cookies();

  const existing = store.get(CSRF_COOKIE_NAME)?.value;
  const token = existing ?? generateCsrfToken();

  if (!existing) {
    store.set(CSRF_COOKIE_NAME, token, csrfCookieOptions());
  }

  return Response.json(
    { token },
    { headers: { "Cache-Control": "no-store" } },
  );
}
