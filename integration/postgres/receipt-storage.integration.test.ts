/**
 * Private receipt storage against the isolated PostgreSQL database.
 *
 * The test creates its own rows and deletes those rows. It does not use the
 * application database.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { readReceiptObject, storeReceiptObject } from "@/lib/receipts/store";
import { attachReceipt, assertCustomerOwnsOrder } from "@/lib/services/payment-service";
import { createSessionToken } from "@/modules/auth/session";
import { assertIsolatedConnection, createOrder, createPayment, marker, removeCreatedFixtures } from "./fixtures";
import { jpegReceipt, pdfReceipt, pngReceipt, webpReceipt } from "../../tests/receipt-samples";

const cookieJar: { value?: string } = {};

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "nexus_session" && cookieJar.value ? { name, value: cookieJar.value } : undefined,
  }),
}));

const { GET } = await import("@/app/api/orders/[orderId]/receipts/[receiptId]/route");

const EXECUTE = process.env.NAX_EXECUTE_POSTGRES_INTEGRATION === "1";

const png = pngReceipt;
const jpeg = jpegReceipt;
const webp = webpReceipt;
const pdf = pdfReceipt;

describe.skipIf(!EXECUTE)("private payment receipts", () => {
  let userId = "";
  let roleId = "";
  let createdRole = false;
  let sessionToken = "";

  beforeAll(async () => {
    await assertIsolatedConnection();
    const existing = await prisma.role.findUnique({ where: { name: "READ_ONLY" } });
    if (existing) {
      roleId = existing.id;
    } else {
      const role = await prisma.role.create({
        data: { name: "READ_ONLY", description: "Isolated receipt test", permissions: "" },
      });
      roleId = role.id;
      createdRole = true;
    }
    const user = await prisma.user.create({
      data: {
        email: `receipt-${marker()}@isolated-test.invalid`,
        name: "Iso Test",
        passwordHash: "$2b$12$isolatedtestisolatedtestisolatedtestisolatedtestisoxx",
        roleId,
        active: true,
      },
    });
    userId = user.id;
    const sessionId = randomUUID();
    await prisma.session.create({
      data: { id: sessionId, userId, expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
    });
    cookieJar.value = await createSessionToken({
      userId,
      email: user.email,
      name: user.name,
      role: "READ_ONLY",
      sessionId,
    });
    sessionToken = cookieJar.value ?? "";
    if (!sessionToken) throw new Error("The test session was not created.");
  });

  afterAll(async () => {
    cookieJar.value = undefined;
    await removeCreatedFixtures();
    if (userId) {
      await prisma.session.deleteMany({ where: { userId } });
      await prisma.user.delete({ where: { id: userId } }).catch(() => undefined);
    }
    if (createdRole && roleId) {
      await prisma.role.delete({ where: { id: roleId } }).catch(() => undefined);
    }
  });

  async function orderWithPayment() {
    const order = await createOrder("AWAITING_CUSTOMER_PAYMENT");
    const paymentId = await createPayment(order.id, "UNPAID");
    await prisma.orderTracking.create({
      data: { orderId: order.id, accessCode: `RC${marker().slice(-8).toUpperCase()}` },
    });
    const tracking = await prisma.orderTracking.findUniqueOrThrow({ where: { orderId: order.id } });
    return { ...order, paymentId, accessCode: tracking.accessCode };
  }

  it("stores PNG, JPEG, WebP, and PDF bytes without changing the payment", async () => {
    const order = await orderWithPayment();
    const files = [
      { buffer: png, filename: "proof.png", contentType: "image/png" },
      { buffer: jpeg, filename: "proof.jpeg", contentType: "image/jpeg" },
      { buffer: webp, filename: "proof.webp", contentType: "image/webp" },
      { buffer: pdf, filename: "proof.pdf", contentType: "application/pdf" },
    ];

    for (const file of files) {
      await assertCustomerOwnsOrder(order.id, order.accessCode.toLowerCase());
      const stored = await attachReceipt(order.paymentId, file, null);
      const row = await prisma.paymentReceipt.findUniqueOrThrow({ where: { id: stored.receiptId } });
      expect(row.orderId).toBe(order.id);
      expect(row.storagePath.startsWith("pglo:")).toBe(true);
      expect(row.filename).not.toContain("..");
      const bytes = await readReceiptObject(row.storagePath);
      expect(bytes?.equals(file.buffer)).toBe(true);
    }

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: order.paymentId } });
    expect(payment.status).toBe("UNPAID");
    expect(await prisma.approval.count({ where: { orderId: order.id } })).toBe(0);
    const again = await attachReceipt(order.paymentId, files[0]!, null);
    const first = await prisma.paymentReceipt.findFirstOrThrow({
      where: { paymentId: order.paymentId, contentType: "image/png" },
    });
    expect(again.receiptId).toBe(first.id);
    expect(await prisma.paymentReceipt.count({ where: { paymentId: order.paymentId, contentType: "image/png" } })).toBe(1);
  });

  it("rejects a fake extension, an unsupported type, an empty file, and another customer's code", async () => {
    const order = await orderWithPayment();
    const other = await orderWithPayment();
    await expect(
      attachReceipt(order.paymentId, { buffer: Buffer.from("<html></html>"), filename: "shot.png", contentType: "image/png" }, null),
    ).rejects.toThrow(/PNG, JPEG, WebP, or PDF/);
    await expect(
      attachReceipt(order.paymentId, { buffer: png, filename: "shot.png", contentType: "image/gif" }, null),
    ).rejects.toThrow(/not supported/);
    await expect(
      attachReceipt(order.paymentId, { buffer: Buffer.alloc(0), filename: "empty.png", contentType: "image/png" }, null),
    ).rejects.toThrow(/empty/);
    await expect(assertCustomerOwnsOrder(order.id, other.accessCode)).rejects.toThrow(/could not be confirmed/);
    expect(await prisma.paymentReceipt.count({ where: { orderId: order.id } })).toBe(0);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: order.paymentId } })).status).toBe("UNPAID");
  });

  it("removes a stored object when the surrounding transaction rolls back", async () => {
    let pointer = "";
    await expect(
      prisma.$transaction(async (tx) => {
        pointer = await storeReceiptObject(tx, png);
        throw new Error("storage follow-up failed");
      }),
    ).rejects.toThrow(/storage follow-up failed/);
    expect(await readReceiptObject(pointer)).toBeNull();
  });

  it("serves a preview and a download only to a signed-in viewer of that order", async () => {
    const order = await orderWithPayment();
    const other = await orderWithPayment();
    const stored = await attachReceipt(
      order.paymentId,
      { buffer: pdf, filename: "transfer.pdf", contentType: "application/pdf" },
      null,
    );
    const image = await attachReceipt(
      order.paymentId,
      { buffer: png, filename: "transfer.png", contentType: "image/png" },
      null,
    );

    cookieJar.value = undefined;
    const anonymous = await GET(new Request("http://localhost/receipt"), {
      params: Promise.resolve({ orderId: order.id, receiptId: stored.receiptId }),
    });
    expect(anonymous.status).toBe(401);

    cookieJar.value = sessionToken;
    const wrongOrder = await GET(new Request("http://localhost/receipt"), {
      params: Promise.resolve({ orderId: other.id, receiptId: stored.receiptId }),
    });
    expect(wrongOrder.status).toBe(404);

    const preview = await GET(new Request("http://localhost/receipt?disposition=inline"), {
      params: Promise.resolve({ orderId: order.id, receiptId: image.receiptId }),
    });
    expect(preview.status).toBe(200);
    expect(preview.headers.get("content-type")).toBe("image/png");
    expect(preview.headers.get("x-content-type-options")).toBe("nosniff");
    expect(preview.headers.get("content-disposition")).toContain("inline");
    expect(preview.headers.get("cache-control")).toContain("no-store");
    const previewBytes = Buffer.from(await preview.arrayBuffer());
    expect(previewBytes.equals(png)).toBe(true);

    const download = await GET(new Request("http://localhost/receipt?disposition=attachment"), {
      params: Promise.resolve({ orderId: order.id, receiptId: stored.receiptId }),
    });
    expect(download.status).toBe(200);
    expect(download.headers.get("content-type")).toBe("application/pdf");
    expect(download.headers.get("content-disposition")).toContain("attachment");
    const downloadBytes = Buffer.from(await download.arrayBuffer());
    expect(downloadBytes.subarray(0, 5).toString()).toBe("%PDF-");

    const audits = await prisma.auditLog.findMany({
      where: { entityId: { in: [stored.receiptId, image.receiptId] } },
      select: { action: true, detail: true },
    });
    expect(audits.map((audit) => audit.action).sort()).toEqual([
      "payment.receipt_downloaded",
      "payment.receipt_previewed",
      "payment.receipt_uploaded",
      "payment.receipt_uploaded",
    ]);
    expect(JSON.stringify(audits)).not.toContain("pglo:");
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: order.paymentId } })).status).toBe("UNPAID");
  });
});
