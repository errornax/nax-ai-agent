import { z } from "zod";
import { enforceApiPermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import { recordPurchaseExecution, ProcurementError } from "@/lib/services/procurement-service";
import { resolveEmployeeId } from "@/lib/services/actor";

export const dynamic = "force-dynamic";

const ExecuteSchema = z.object({
  purchaseRequestId: z.string().min(1),
  externalReference: z.string().trim().min(1, "The supplier's reference is required.").max(200),
});

/**
 * Record the outcome of an executed purchase.
 *
 * The purchase must already carry an administrator's approval. The supplier's
 * reference is required and is never invented.
 */
export async function POST(request: Request) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );

  if (!csrfValid) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const auth = await enforceApiPermission("purchases.execute");
  if (auth instanceof Response) return auth;
  const session = auth;

  const body = await request.json().catch(() => null);
  const parsed = ExecuteSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request." },
      { status: 400 },
    );
  }

  try {
    const employeeId = await resolveEmployeeId(session.userId);

    await recordPurchaseExecution({
      purchaseRequestId: parsed.data.purchaseRequestId,
      externalReference: parsed.data.externalReference,
      actorId: employeeId,
    });

    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof ProcurementError) {
      return Response.json({ error: error.message }, { status: 400 });
    }

    return Response.json(
      { error: error instanceof Error ? error.message : "The purchase could not be recorded." },
      { status: 400 },
    );
  }
}
