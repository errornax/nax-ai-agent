import { enforceApiPermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import { runOrchestrator } from "@/lib/services/orchestrator";

export const dynamic = "force-dynamic";

/**
 * Run one pass of the orchestrator.
 *
 * The orchestrator only ever prepares work. It does not approve a payment,
 * authorise a purchase or release a delivery — those remain administrator
 * actions, and they are recorded in the audit log when they happen.
 */
export async function POST(request: Request) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );

  if (!csrfValid) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const auth = await enforceApiPermission("agents.manage");
  if (auth instanceof Response) return auth;

  const result = await runOrchestrator();

  return Response.json(result);
}
