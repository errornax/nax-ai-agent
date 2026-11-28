import { z } from "zod";
import { requirePermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import { prepareDelivery, DeliveryError } from "@/lib/services/delivery-service";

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

  await requirePermission("deliveries.execute");

  const body = await request.json().catch(() => null);
  const parsed = PrepareSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  try {
    const result = await prepareDelivery({ orderId: parsed.data.orderId });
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
