import { enforceApiPermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import { resolveEmployeeId } from "@/lib/services/actor";
import { TransferAccountError, updateTransferAccount } from "@/modules/payments/transfer-accounts";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );
  if (!csrfValid) return Response.json({ error: "Invalid request token." }, { status: 403 });

  const auth = await enforceApiPermission("payment_instructions.edit");
  if (auth instanceof Response) return auth;
  const { id } = await context.params;
  const actorId = await resolveEmployeeId(auth.userId);
  const body = await request.json().catch(() => null);
  try {
    const account = await updateTransferAccount(id, body, actorId);
    return Response.json({ account });
  } catch (error) {
    const message = error instanceof TransferAccountError ? error.message : "The account could not be saved.";
    return Response.json({ error: message }, { status: 400 });
  }
}
