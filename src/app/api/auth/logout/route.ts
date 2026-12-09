import { cookies } from "next/headers";
import { logout } from "@/modules/auth/auth-service";
import { getSession } from "@/modules/auth/session";
import { CSRF_COOKIE_NAME, SESSION_COOKIE_NAME } from "@/modules/auth/session";

export const dynamic = "force-dynamic";

/**
 * Sign out.
 *
 * Revokes the session server-side and clears both the session and CSRF
 * cookies.
 */
export async function POST() {
  const session = await getSession();

  await logout(session?.sid, session?.sub, session?.employeeId ?? null);

  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
  store.delete(CSRF_COOKIE_NAME);

  return Response.json({ ok: true });
}
