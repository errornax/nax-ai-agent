import { z } from "zod";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import { sendOTP } from "@/lib/services/email-verification";
import { resolveEmailProvider } from "@/lib/email/provider";

export const dynamic = "force-dynamic";

const SendOTPSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").max(254),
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
  const parsed = SendOTPSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid email address." },
      { status: 400 },
    );
  }

  const { email } = parsed.data;

  // Check if email provider is configured
  const resolved = resolveEmailProvider();
  if (!resolved.enabled) {
    return Response.json(
      { error: "Email verification is not available. Please contact support." },
      { status: 503 },
    );
  }

  try {
    const { otp, expiresAt } = await sendOTP(parsed.data.email, "checkout");

    // Send the OTP via email
    const provider = resolved.provider;
    const result = await provider.send({
      to: parsed.data.email,
      subject: "Your NAX verification code",
      html: `<p>Your verification code is: <strong>${otp}</strong></p><p>This code expires in 10 minutes.</p>`,
      text: `Your verification code is: ${otp}. This code expires in 10 minutes.`,
      idempotencyKey: `otp-send-${parsed.data.email}-${Date.now()}`,
    });

    return Response.json({
      ok: true,
      message: "Verification code sent. Please check your email.",
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
  } catch (error) {
    return Response.json(
      { error: "Failed to send verification code. Please try again." },
      { status: 500 },
    );
  }
}