import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { resolveEmployeeId } from "@/lib/services/actor";
import { enforceApiPermission } from "@/modules/auth/guards";
import { contentDisposition, safeDownloadName, type ReceiptContentType } from "@/lib/receipts/inspect";
import { readReceiptObject } from "@/lib/receipts/store";

export const dynamic = "force-dynamic";

const ALLOWED: ReadonlySet<string> = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
]);

/**
 * Serve one receipt that belongs to this order.
 *
 * The caller must already be allowed to view orders. The order id in the
 * path has to be the receipt's order. The response is the file itself.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ orderId: string; receiptId: string }> },
) {
  const auth = await enforceApiPermission("orders.view");
  if (auth instanceof Response) return auth;

  const { orderId, receiptId } = await context.params;
  const disposition = new URL(request.url).searchParams.get("disposition");
  const kind = disposition === "attachment" ? "attachment" : "inline";

  const receipt = await prisma.paymentReceipt.findFirst({
    where: { id: receiptId, orderId },
    select: {
      id: true,
      orderId: true,
      filename: true,
      contentType: true,
      storagePath: true,
    },
  });

  if (!receipt || !ALLOWED.has(receipt.contentType)) {
    return Response.json({ error: "That receipt could not be found." }, { status: 404 });
  }

  const bytes = await readReceiptObject(receipt.storagePath);
  if (!bytes) {
    return Response.json({ error: "The receipt file is not stored." }, { status: 404 });
  }

  const contentType = receipt.contentType as ReceiptContentType;
  const filename = safeDownloadName(receipt.filename, contentType);

  try {
    const actorId = await resolveEmployeeId(auth.userId);
    await writeAuditLog({
      entityType: "PaymentReceipt",
      entityId: receipt.id,
      orderId: receipt.orderId,
      action: kind === "attachment" ? "payment.receipt_downloaded" : "payment.receipt_previewed",
      actorId,
      detail: { userId: auth.userId, contentType, sizeBytes: bytes.length },
    });
  } catch (error) {
    logger.error("receipt.audit_failed", {
      receiptId: receipt.id,
      error: error instanceof Error ? error.name : "unknown",
    });
  }

  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": contentDisposition(kind, filename),
      "Content-Length": String(bytes.length),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
      "Cache-Control": "private, no-store",
    },
  });
}
