import { prisma } from "@/lib/prisma";
import { accessCodesMatch, contentDisposition, safeDownloadName, type ReceiptContentType } from "@/lib/receipts/inspect";
import { readReceiptObject } from "@/lib/receipts/store";

export const dynamic = "force-dynamic";

const ALLOWED: ReadonlySet<string> = new Set(["image/png", "image/jpeg", "image/webp", "application/pdf"]);

/**
 * The customer who holds the order access code can read that order's receipt.
 * A different order id or a different code receives the same not-found response.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ orderId: string; receiptId: string }> },
) {
  const { orderId, receiptId } = await context.params;
  const code = new URL(request.url).searchParams.get("code") ?? "";
  const tracking = await prisma.orderTracking.findUnique({
    where: { orderId },
    select: { accessCode: true },
  });
  if (!tracking || !accessCodesMatch(tracking.accessCode, code)) {
    return Response.json({ error: "That receipt could not be found." }, { status: 404 });
  }

  const receipt = await prisma.paymentReceipt.findFirst({
    where: { id: receiptId, orderId },
    select: { id: true, filename: true, contentType: true, storagePath: true },
  });
  if (!receipt || !ALLOWED.has(receipt.contentType)) {
    return Response.json({ error: "That receipt could not be found." }, { status: 404 });
  }

  const bytes = await readReceiptObject(receipt.storagePath);
  if (!bytes) return Response.json({ error: "That receipt could not be found." }, { status: 404 });

  const contentType = receipt.contentType as ReceiptContentType;
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": contentDisposition("inline", safeDownloadName(receipt.filename, contentType)),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
