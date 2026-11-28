import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import { submitTransferReport, attachReceipt } from "@/lib/services/payment-service";
import { isPaymentProvider } from "@/lib/workflow/payment-verification";

export const dynamic = "force-dynamic";

const ReportSchema = z.object({
  orderId: z.string().min(1),
  provider: z.enum(["al_rajhi", "urpay"]),
  amount: z.number().positive(),
  transferReference: z.string().trim().min(1).max(120),
  transferDate: z.string().optional(),
});

/**
 * A customer reports that they have made a bank transfer.
 *
 * This records the report and raises an administrator notification. It does
 * NOT verify the payment and does NOT mark the order as paid — only a real
 * bank or gateway reference can do that.
 */
export async function POST(request: Request) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );

  if (!csrfValid) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const contentType = request.headers.get("content-type") ?? "";

  // A multipart request carries a receipt image alongside the report.
  if (contentType.includes("multipart/form-data")) {
    return handleMultipart(request);
  }

  const body = await request.json().catch(() => null);
  const parsed = ReportSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json({ error: "Please provide the transfer details." }, { status: 400 });
  }

  if (!isPaymentProvider(parsed.data.provider)) {
    return Response.json({ error: "Unknown payment method." }, { status: 400 });
  }

  const order = await prisma.order.findUnique({ where: { id: parsed.data.orderId } });
  if (!order) {
    return Response.json({ error: "That order does not exist." }, { status: 404 });
  }

  try {
    const result = await submitTransferReport({
      orderId: parsed.data.orderId,
      provider: parsed.data.provider,
      amount: parsed.data.amount,
      transferReference: parsed.data.transferReference,
      transferDate: parsed.data.transferDate ? new Date(parsed.data.transferDate) : null,
    });

    return Response.json({ ok: true, paymentId: result.paymentId });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not record the transfer report." },
      { status: 400 },
    );
  }
}

/** Handle a transfer report that includes a receipt image. */
async function handleMultipart(request: Request) {
  const form = await request.formData().catch(() => null);
  if (!form) {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  const orderId = form.get("orderId");
  const provider = form.get("provider");
  const amount = Number(form.get("amount"));
  const transferReference = form.get("transferReference");
  const transferDate = form.get("transferDate");

  if (
    typeof orderId !== "string" ||
    typeof provider !== "string" ||
    !Number.isFinite(amount) ||
    typeof transferReference !== "string"
  ) {
    return Response.json({ error: "Please provide the transfer details." }, { status: 400 });
  }

  if (!isPaymentProvider(provider)) {
    return Response.json({ error: "Unknown payment method." }, { status: 400 });
  }

  let paymentId: string;

  try {
    const result = await submitTransferReport({
      orderId,
      provider,
      amount,
      transferReference,
      transferDate: typeof transferDate === "string" && transferDate ? new Date(transferDate) : null,
    });
    paymentId = result.paymentId;
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not record the transfer report." },
      { status: 400 },
    );
  }

  // The receipt is optional. It is stored as supporting evidence only.
  const file = form.get("receipt");
  if (file instanceof File && file.size > 0) {
    try {
      const buffer = Buffer.from(await file.arrayBuffer());
      await attachReceipt(
        paymentId,
        { buffer, filename: file.name, contentType: file.type },
        null,
      );
    } catch (error) {
      // The report was recorded; the receipt failed. Tell the customer
      // plainly so they can try attaching it again.
      return Response.json(
        {
          ok: true,
          paymentId,
          receiptError:
            error instanceof Error ? error.message : "The receipt could not be uploaded.",
        },
        { status: 200 },
      );
    }
  }

  return Response.json({ ok: true, paymentId });
}
