import { z } from "zod";
import { enforceApiPermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import { recordSnapshot, SupplierError } from "@/lib/services/supplier-service";

export const dynamic = "force-dynamic";

const SnapshotSchema = z.object({
  supplierId: z.string().min(1),
  externalProductId: z.string().trim().min(1).max(200),
  productName: z.string().trim().min(1).max(300),
  price: z.number().min(0),
  currency: z.string().trim().length(3).default("SAR"),
  stockStatus: z.enum(["in_stock", "out_of_stock", "unlimited", "unknown"]).default("unknown"),
  minQuantity: z.number().int().positive().nullable().optional(),
  maxQuantity: z.number().int().positive().nullable().optional(),
  evidence: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Record a supplier catalogue observation.
 *
 * Requires the `supplier.manage` permission.
 */
export async function POST(request: Request) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );

  if (!csrfValid) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const auth = await enforceApiPermission("supplier.manage");
  if (auth instanceof Response) return auth;
  const session = auth;

  const body = await request.json().catch(() => null);
  const parsed = SnapshotSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid observation." },
      { status: 400 },
    );
  }

  try {
    const snapshot = await recordSnapshot({
      ...parsed.data,
      checkedById: session.userId,
    });

    return Response.json({ ok: true, snapshotId: snapshot.id });
  } catch (error) {
    if (error instanceof SupplierError) {
      return Response.json({ error: error.message }, { status: 400 });
    }

    return Response.json(
      { error: error instanceof Error ? error.message : "The observation could not be recorded." },
      { status: 400 },
    );
  }
}
