import { PlanCheckoutError, placePlanOrder } from "@/modules/storefront/plan-checkout";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );
  if (!csrfValid) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  try {
    const result = await placePlanOrder(body);
    return Response.json({
      ok: true,
      reference: result.reference,
      accessCode: result.accessCode,
      totalAmount: result.totalAmount,
      currency: result.currency,
      created: result.created,
    });
  } catch (error) {
    const message = error instanceof PlanCheckoutError ? error.message : "The order could not be placed.";
    return Response.json({ error: message }, { status: 400 });
  }
}
