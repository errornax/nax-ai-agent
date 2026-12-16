import { z } from "zod";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import { verifyOTP } from "@/lib/services/email-verification";

export const dynamic = "force-dynamic";

const VerifyOTPSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").max(254),
  code: z.string().trim().length(6, "Verification code must be 6 digits."),
}).strict();

export async function POST(request: Request) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );
  if (!csrfValid) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = VerifyOTPSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid code." },
      { status: 400 },
    );
  }

  const result = await verifyOTP(parsed.data.email, parsed.data.code);

  if (!result.verified) {
    if (result.expired) {
      return Response.json(
        { error: "The verification code has expired. Please request a new one." },
        { status: 400 },
      );
    }
    if (result.maxAttemptsExceeded) {
      return Response.json(
        { error: "Too many failed attempts. Please request a new code." },
        { status: 400 },
      );
    }
    return Response.json(
      { error: "Invalid verification code. Please try again." },
      { status: 400 },
    );
  }

  return Response.json({
    ok: true,
    message: "Email verified successfully.",
  });
}