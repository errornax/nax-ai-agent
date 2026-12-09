import { z } from "zod";
import { ADMINISTRATOR_TEST_RECIPIENT, sendAdministratorTestEmail } from "@/lib/email/admin-test-mail";
import { EmailProviderError, redactProviderError } from "@/lib/email/provider";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { enforceApiPermission } from "@/modules/auth/guards";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";

export const dynamic = "force-dynamic";

const TestRequestSchema = z.object({}).strict();

/**
 * Send one test message to the fixed test recipient.
 *
 * The caller cannot choose a recipient. Order records are not read, and the
 * order-notice provider is not used.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = TestRequestSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return Response.json(
      { error: "The test message can be sent only to the administrator." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );
  if (!csrfValid) {
    return Response.json(
      { error: "Invalid request token." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const auth = await enforceApiPermission("settings.manage");
  if (auth instanceof Response) return auth;

  try {
    const result = await sendAdministratorTestEmail({
      apiKey: process.env.EMAIL_TEST_API_KEY ?? "",
      from: process.env.EMAIL_TEST_FROM ?? "",
    });
    return Response.json(
      { ok: true, recipient: ADMINISTRATOR_TEST_RECIPIENT, messageId: result.messageId },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const disabled = error instanceof EmailProviderError && error.message === "Email delivery is disabled.";
    return Response.json(
      { error: redactProviderError(error) },
      { status: disabled ? 503 : 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
