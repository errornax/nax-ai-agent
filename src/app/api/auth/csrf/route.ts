import { cookies } from "next/headers";
import { ApiAuthError, requireApiSession } from "@/modules/auth/guards";
import { generateCsrfToken, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_COOKIE_NAME, csrfCookieOptions } from "@/modules/auth/session";

export const dynamic = "force-dynamic";

/**
 * Issue the session CSRF cookie for a signed-in administrator.
 *
 * An existing cookie is reused, so opening another tab or switching language
 * does not invalidate a token a form already read. A missing cookie is
 * replaced once. The token is not included in the body; the browser reads
 * the cookie it will actually send.
 */
export async function GET(request: Request) {
  try {
    await requireApiSession();
  } catch (error) {
    if (error instanceof ApiAuthError) {
      return Response.json(
        { error: error.message },
        { status: error.status, headers: { "Cache-Control": "no-store" } },
      );
    }
    throw error;
  }

  const store = await cookies();
  const fromRequest = readCsrfCookie(request);
  const existing = fromRequest ?? store.get(CSRF_COOKIE_NAME)?.value ?? null;
  const token = existing ?? generateCsrfToken();

  if (!fromRequest) {
    store.set(CSRF_COOKIE_NAME, token, csrfCookieOptions());
  }

  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
