import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { enforceApiPermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import {
  createPurchaseRequest,
  ProcurementError,
} from "@/lib/services/procurement-service";
import { requireEmployeeId } from "@/lib/services/actor";

export const dynamic = "force-dynamic";

const RequestSchema = z.object({
  orderId: z.string().min(1),
  supplierId: z.string().min(1),
  productId: z.string().min(1),
  quantity: z.number().int().min(1).max(1000),
  unitCost: z.number().min(0),
  currency: z.string().trim().max(8).optional(),
  externalProductId: z.string().trim().min(1).max(120),
  supplierReference: z.string().trim().max(120).optional(),
  rationale: z.string().trim().max(1000).optional(),
});

/**
 * Raise a purchase request.
 *
 * Viewing purchase requests is not enough. Creating one requires
 * `purchases.execute`. The request still waits for an explicit administrator
 * approval before anything is bought.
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
  const parsed = RequestSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid purchase request." },
      { status: 400 },
    );
  }

  try {
    const employeeId = await requireEmployeeId(session.userId);

    const result = await createPurchaseRequest({
      ...parsed.data,
      requestedById: employeeId,
    });

    return Response.json({
      ok: true,
      requestId: result.requestId,
      purchaseId: result.purchaseId,
      summary: result.summary,
    });
  } catch (error) {
    if (error instanceof ProcurementError) {
      return Response.json({ error: error.message }, { status: 400 });
    }

    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "The purchase request could not be raised.",
      },
      { status: 400 },
    );
  }
}
