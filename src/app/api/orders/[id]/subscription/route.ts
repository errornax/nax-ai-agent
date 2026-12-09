import { z } from "zod";
import { enforceApiPermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import { resolveEmployeeId } from "@/lib/services/actor";
import type { Permission } from "@/modules/auth/permissions";
import {
  confirmSubscriptionPayment,
  deliverSubscription,
  markSubscriptionReady,
  rejectSubscriptionReceipt,
  retrySubscriptionEmail,
  saveSubscriptionDraft,
  SubscriptionHandoffError,
} from "@/lib/services/subscription-handoff";

export const dynamic = "force-dynamic";

const ActionSchema = z.object({
  action: z.enum(["confirm_payment", "reject_receipt", "request_reupload", "save", "ready", "deliver", "retry_email"]),
  bankReference: z.string().trim().max(120).optional(),
  reason: z.string().trim().max(2000).optional(),
  activationCode: z.string().max(500).optional(),
  activationMethod: z.string().max(500).optional(),
  instructions: z.string().max(4000).optional(),
  startsAt: z.string().max(40).optional(),
  endsAt: z.string().max(40).optional(),
  notes: z.string().max(2000).optional(),
});

const PERMISSION: Record<z.infer<typeof ActionSchema>["action"], Permission> = {
  confirm_payment: "payments.approve",
  reject_receipt: "payments.approve",
  request_reupload: "payments.approve",
  save: "orders.update",
  ready: "orders.update",
  deliver: "deliveries.authorize",
  retry_email: "deliveries.authorize",
};

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );
  if (!csrfValid) return Response.json({ error: "Invalid request token." }, { status: 403 });

  const body = await request.json().catch(() => null);
  const parsed = ActionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "The subscription action is not valid." }, { status: 400 });
  }

  const auth = await enforceApiPermission(PERMISSION[parsed.data.action]);
  if (auth instanceof Response) return auth;
  const actorId = await resolveEmployeeId(auth.userId);
  if (!actorId) {
    return Response.json(
      { error: "This account is not linked to an employee record, so its decisions cannot be attributed." },
      { status: 403 },
    );
  }

  const { id: orderId } = await context.params;
  try {
    if (parsed.data.action === "confirm_payment") {
      await confirmSubscriptionPayment({
        orderId,
        actorId,
        bankReference: parsed.data.bankReference ?? "",
        reason: parsed.data.reason ?? "Bank transfer confirmed by the administrator.",
      });
    } else if (parsed.data.action === "reject_receipt" || parsed.data.action === "request_reupload") {
      const reason =
        parsed.data.reason ??
        (parsed.data.action === "request_reupload" ? "Please attach the receipt again." : "");
      await rejectSubscriptionReceipt({ orderId, actorId, reason });
    } else if (parsed.data.action === "save") {
      await saveSubscriptionDraft({ orderId, actorId, body: parsed.data });
    } else if (parsed.data.action === "ready") {
      await markSubscriptionReady({ orderId, actorId });
    } else if (parsed.data.action === "deliver") {
      const result = await deliverSubscription({ orderId, actorId });
      return Response.json({ ok: true, emailStatus: result.emailStatus });
    } else {
      const result = await retrySubscriptionEmail({ orderId, actorId });
      return Response.json({ ok: true, emailStatus: result.emailStatus });
    }
    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof SubscriptionHandoffError ? error.message : "The subscription action was refused.";
    return Response.json({ error: message }, { status: 400 });
  }
}
