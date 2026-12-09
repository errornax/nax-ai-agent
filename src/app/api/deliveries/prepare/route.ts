import { z } from "zod";
import { enforceApiPermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import { prepareDelivery, DeliveryError } from "@/lib/services/delivery-service";
import { resolveEmployeeId } from "@/lib/services/actor";

export const dynamic = "force-dynamic";

const PrepareSchema = z.object({
  orderId: z.string().min(1),
});

/**
 * Prepare a delivery.
 *
 * The service refuses unless every delivery condition holds: the payment
 * verified and approved, the purchase confirmed, a code available, quality
 * control passed and delivery authorised.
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
  const session = auth;

  const body = await request.json().catch(() => null);
  const parsed = PrepareSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  const employeeId = await resolveEmployeeId(session.userId);
  if (!employeeId) {
    return Response.json(
      { error: "This account is not linked to an employee record, so its actions cannot be attributed." },
      { status: 403 },
    );
  }

  try {
    const result = await prepareDelivery({ orderId: parsed.data.orderId, actorId: employeeId });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof DeliveryError) {
      return Response.json({ error: error.message }, { status: 400 });
    }

    return Response.json(
      { error: error instanceof Error ? error.message : "The delivery could not be prepared." },
      { status: 400 },
    );
  }
}
