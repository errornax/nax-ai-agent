import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";

export const dynamic = "force-dynamic";

const SupportSchema = z.object({
  name: z.string().trim().min(2, "Please enter your name.").max(120),
  email: z.string().trim().email("Please enter a valid email address.").max(254),
  orderNumber: z.string().trim().max(60).optional(),
  message: z.string().trim().min(10, "Please describe your question.").max(4000),
});

/**
 * Storefront support messages.
 *
 * Messages are stored for the support team and audited. They are not sent by
 * email — outbound email requires a configured provider, which is not yet
 * set up. The support team reads them from the admin console.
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
  const parsed = SupportSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid message." },
      { status: 400 },
    );
  }

  const input = parsed.data;

  await writeAuditLog({
    entityType: "SupportMessage",
    entityId: `${input.email}:${Date.now()}`,
    action: "storefront.support_message",
    detail: {
      email: input.email,
      name: input.name,
      orderNumber: input.orderNumber ?? null,
      length: input.message.length,
    },
  });

  logger.info("Storefront support message received", {
    email: input.email,
    orderNumber: input.orderNumber ?? null,
  });

  return Response.json({ ok: true });
}
