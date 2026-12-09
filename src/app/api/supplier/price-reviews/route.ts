import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { enforceApiPermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import { writeAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

const DecisionSchema = z.object({
  id: z.string().min(1),
  decision: z.enum(["accepted", "rejected"]),
});

/**
 * Record the administrator's decision on a price change.
 *
 * Accepting a price change resumes the paused purchase at the new price.
 * Rejecting it leaves the purchase paused and the order awaiting the
 * administrator's attention — the system never silently purchases at a
 * different price.
 */
export async function POST(request: Request) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );

  if (!csrfValid) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const auth = await enforceApiPermission("purchases.approve");
  if (auth instanceof Response) return auth;
  const session = auth;

  const body = await request.json().catch(() => null);
  const parsed = DecisionSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json({ error: "Invalid decision." }, { status: 400 });
  }

  const change = await prisma.priceChange.findUnique({
    where: { id: parsed.data.id },
    include: { order: { select: { id: true, reference: true } } },
  });

  if (!change) {
    return Response.json({ error: "That price change was not found." }, { status: 404 });
  }

  if (change.reviewStatus !== "pending") {
    return Response.json(
      { error: "That price change has already been reviewed." },
      { status: 409 },
    );
  }

  const accepted = parsed.data.decision === "accepted";

  await prisma.priceChange.update({
    where: { id: change.id },
    data: { reviewStatus: "reviewed" },
  });

  // A rejected price change leaves the purchase paused. An accepted one
  // releases the pause so the purchase can proceed at the new price.
  if (change.orderId) {
    const requestRecord = await prisma.purchaseRequest.findFirst({
      where: { orderId: change.orderId },
    });

    if (requestRecord && requestRecord.status === "paused") {
      await prisma.purchaseRequest.update({
        where: { id: requestRecord.id },
        data: { status: accepted ? "approved" : "paused" },
      });

      await prisma.purchase.updateMany({
        where: { orderId: change.orderId, status: "paused" },
        data: { status: accepted ? "approved" : "paused" },
      });
    }
  }

  await writeAuditLog({
    entityType: "PriceChange",
    entityId: change.id,
    orderId: change.orderId,
    action: accepted
      ? "supplier.price_change_accepted"
      : "supplier.price_change_rejected",
    actorId: session.userId,
    detail: {
      externalProductId: change.externalProductId,
      previousPrice: change.previousPrice,
      newPrice: change.newPrice,
      changePercent: change.changePercent,
      orderReference: change.order?.reference ?? null,
    },
  });

  return Response.json({ ok: true, decision: parsed.data.decision });
}
