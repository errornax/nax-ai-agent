import { z } from "zod";
import { enforceApiPermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import { resolveEmployeeId } from "@/lib/services/actor";
import {
  EmailError,
  listInFlightDispatches,
  recoverInFlightDispatch,
} from "@/lib/services/email-service";

export const dynamic = "force-dynamic";

const UNKNOWN_EXPLANATION =
  "Unknown means the email provider may already have accepted the message. It will not be sent again.";

const RecoverSchema = z.object({
  dispatchId: z.string().min(1),
});

/**
 * List delivery emails stuck in `sending`.
 *
 * The list has no message body. Reading it does not contact the provider
 * and does not change a dispatch.
 */
export async function GET() {
  const auth = await enforceApiPermission("deliveries.view");
  if (auth instanceof Response) return auth;

  const dispatches = await listInFlightDispatches();
  return Response.json({
    dispatches: dispatches.map((dispatch) => ({
      id: dispatch.id,
      orderId: dispatch.orderId,
      orderReference: dispatch.orderReference,
      status: dispatch.status,
      codeCount: dispatch.codeCount,
      createdAt: dispatch.createdAt.toISOString(),
    })),
    explanation: UNKNOWN_EXPLANATION,
  });
}

/**
 * Record a stale `sending` dispatch as `unknown`.
 *
 * This does not send the message and does not authorise a delivery. A
 * dispatch that is already unknown stays unknown.
 */
export async function POST(request: Request) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );

  if (!csrfValid) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const auth = await enforceApiPermission("deliveries.execute");
  if (auth instanceof Response) return auth;

  const body = await request.json().catch(() => null);
  const parsed = RecoverSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  const employeeId = await resolveEmployeeId(auth.userId);
  if (!employeeId) {
    return Response.json(
      { error: "This account is not linked to an employee record, so its actions cannot be attributed." },
      { status: 403 },
    );
  }

  try {
    const result = await recoverInFlightDispatch(parsed.data.dispatchId, employeeId);
    return Response.json({ ok: true, ...result, explanation: UNKNOWN_EXPLANATION });
  } catch (error) {
    if (error instanceof EmailError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    return Response.json(
      { error: error instanceof Error ? error.message : "The email outcome could not be recorded." },
      { status: 400 },
    );
  }
}
