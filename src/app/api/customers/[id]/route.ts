import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { enforceApiPermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";

export const dynamic = "force-dynamic";

const StatusSchema = z.object({
  status: z.enum(["active", "blocked", "lead"]),
  notes: z.string().trim().max(2000).optional(),
});

/**
 * Update a customer's status. Requires the `customers.manage` permission.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );

  if (!csrfValid) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const auth = await enforceApiPermission("customers.manage");
  if (auth instanceof Response) return auth;
  const session = auth;

  const { id } = await params;
  const body = await request.json().catch(() => null);
  const parsed = StatusSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const existing = await prisma.customer.findUnique({ where: { id } });
  if (!existing) {
    return Response.json({ error: "Customer not found." }, { status: 404 });
  }

  const customer = await prisma.customer.update({
    where: { id },
    data: {
      status: parsed.data.status,
      ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
    },
  });

  await writeAuditLog({
    entityType: "Customer",
    entityId: id,
    action: "customer.status_changed",
    actorId: session.userId,
    detail: { from: existing.status, to: customer.status },
  });

  return Response.json({ ok: true, status: customer.status });
}
