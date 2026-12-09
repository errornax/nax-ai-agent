import { z } from "zod";
import { enforceApiPermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import { recordInspection, DeliveryError, QUALITY_CHECKS } from "@/lib/services/delivery-service";
import { requireEmployeeId } from "@/lib/services/actor";

export const dynamic = "force-dynamic";

const CHECK_KEYS = QUALITY_CHECKS.map((check) => check.key) as [string, ...string[]];

const InspectionSchema = z.object({
  orderId: z.string().min(1),
  checks: z.array(
    z.object({
      key: z.enum(CHECK_KEYS),
      passed: z.boolean(),
      note: z.string().trim().max(500).optional(),
    }),
  ),
  rejectionReason: z.string().trim().max(1000).optional(),
  notes: z.string().trim().max(2000).optional(),
});

/**
 * Record a quality inspection.
 *
 * A rejection blocks the delivery outright. The inspection is attributed to
 * the employee who performed it.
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
  const parsed = InspectionSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid inspection." },
      { status: 400 },
    );
  }

  try {
    const employeeId = await requireEmployeeId(session.userId);

    const result = await recordInspection({
      orderId: parsed.data.orderId,
      inspectorId: employeeId,
      checks: parsed.data.checks as Array<{
        key: (typeof QUALITY_CHECKS)[number]["key"];
        passed: boolean;
        note?: string;
      }>,
      rejectionReason: parsed.data.rejectionReason ?? null,
      notes: parsed.data.notes ?? null,
    });

    return Response.json({ ok: true, status: result.status });
  } catch (error) {
    if (error instanceof DeliveryError) {
      return Response.json({ error: error.message }, { status: 400 });
    }

    return Response.json(
      { error: error instanceof Error ? error.message : "The inspection could not be recorded." },
      { status: 400 },
    );
  }
}
