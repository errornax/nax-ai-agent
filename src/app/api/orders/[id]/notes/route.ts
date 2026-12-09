import { z } from "zod";
import { addInternalNote } from "@/lib/services/order-service";
import { enforceApiPermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";

export const dynamic = "force-dynamic";

const NoteSchema = z.object({
  note: z.string().trim().min(1, "A note cannot be empty.").max(2000),
});

/**
 * Add an internal note to an order.
 *
 * Any signed-in session is not enough. The caller must hold `orders.update`,
 * so a read-only account cannot change an order.
 */
export async function POST(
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

  const auth = await enforceApiPermission("orders.update");
  if (auth instanceof Response) return auth;
  const session = auth;

  const { id } = await params;
  const body = await request.json().catch(() => null);
  const parsed = NoteSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json({ error: "Invalid note." }, { status: 400 });
  }

  try {
    await addInternalNote(id, parsed.data.note, session.userId);
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not add the note." },
      { status: 400 },
    );
  }
}
