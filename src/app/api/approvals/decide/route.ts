import { z } from "zod";
import { enforceApiPermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import {
  recordDecision,
  GATE_PERMISSIONS,
  ApprovalError,
} from "@/lib/services/approval-service";
import { isApprovalStage } from "@/lib/workflow/approvals";
import { resolveEmployeeId, resolveEmployeeRole } from "@/lib/services/actor";

export const dynamic = "force-dynamic";

const DecisionSchema = z.object({
  orderId: z.string().min(1),
  stage: z.enum(["payment_approval", "purchase_approval", "delivery_authorization"]),
  decision: z.enum(["approve", "reject", "request_evidence", "manual_review"]),
  reason: z.string().trim().min(1, "A decision reason is required.").max(2000),
});

/**
 * Record an administrator decision on a gate.
 *
 * The permission required depends on the gate. An administrator can hold all
 * of them, but a FINANCE officer cannot approve a delivery.
 */
export async function POST(request: Request) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );

  if (!csrfValid) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = DecisionSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid decision." },
      { status: 400 },
    );
  }

  const { stage } = parsed.data;

  if (!isApprovalStage(stage)) {
    return Response.json({ error: "Unknown approval gate." }, { status: 400 });
  }

  // The permission is checked before the session is used for anything else.
  const auth = await enforceApiPermission(GATE_PERMISSIONS[stage] as never);
  if (auth instanceof Response) return auth;
  const session = auth;

  // The decision is attributed to the employee who performs the work. If the
  // account is not linked to an employee, the decision cannot be attributed
  // and is refused.
  const employeeId = await resolveEmployeeId(session.userId);
  if (!employeeId) {
    return Response.json(
      { error: "This account is not linked to an employee record, so its decisions cannot be attributed." },
      { status: 403 },
    );
  }

  const actorRole = (await resolveEmployeeRole(employeeId)) ?? session.role;

  try {
    const result = await recordDecision({
      orderId: parsed.data.orderId,
      stage,
      decision: parsed.data.decision,
      actorId: employeeId,
      actorRole,
      reason: parsed.data.reason,
    });

    return Response.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof ApprovalError) {
      return Response.json({ error: error.message }, { status: 400 });
    }

    return Response.json(
      { error: error instanceof Error ? error.message : "The decision could not be recorded." },
      { status: 400 },
    );
  }
}
