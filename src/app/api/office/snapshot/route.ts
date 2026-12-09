import { ApiAuthError, requireApiSession } from "@/modules/auth/guards";
import { loadOfficeSnapshot } from "@/lib/office/data";

export const dynamic = "force-dynamic";

/**
 * The office snapshot.
 *
 * A signed-in viewer can read the same figures the office page already
 * shows. The route has no write path: it does not approve, purchase,
 * deliver, or change an agent.
 */
export async function GET() {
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

  const snapshot = await loadOfficeSnapshot();

  return Response.json(snapshot, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
