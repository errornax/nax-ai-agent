import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import { verifyPayment } from "@/lib/services/payment-service";
import { writeAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

const VerifySchema = z.object({
  paymentId: z.string().min(1),
  // The reference returned by the provider, or read from the receiving
  // account. A screenshot is never accepted here.
  gatewayReference: z.string().trim().min(1, "A transaction reference is required."),
  verificationMethod: z.enum([
    "gateway_api_callback",
    "gateway_api_query",
    "manual_bank_confirmation",
    "bank_statement_match",
  ]),
});

/**
 * Verify a payment against a real provider reference.
 *
 * Requires the `payments.approve` permission. The receipt image is never
 * consulted — a receipt is supporting evidence only.
 */
export async function POST(request: Request) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );

  if (!csrfValid) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const session = await requirePermission("payments.approve");

  const body = await request.json().catch(() => null);
  const parsed = VerifySchema.safeParse(body);

  if (!parsed.success) {
    return Response.json({ error: "Invalid verification details." }, { status: 400 });
  }

  const payment = await prisma.payment.findUnique({
    where: { id: parsed.data.paymentId },
  });

  if (!payment) {
    return Response.json({ error: "That payment does not exist." }, { status: 404 });
  }

  try {
    await verifyPayment(parsed.data.paymentId, {
      gatewayReference: parsed.data.gatewayReference,
      verificationMethod: parsed.data.verificationMethod,
      actorId: session.userId,
    });

    await writeAuditLog({
      entityType: "Payment",
      entityId: parsed.data.paymentId,
      orderId: payment.orderId,
      action: "payment.verified_by_staff",
      actorId: session.userId,
      detail: {
        gatewayReference: parsed.data.gatewayReference,
        verificationMethod: parsed.data.verificationMethod,
      },
    });

    return Response.json({ ok: true });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "The payment could not be verified." },
      { status: 400 },
    );
  }
}
