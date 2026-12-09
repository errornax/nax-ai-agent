/**
 * New-order email notices against the isolated PostgreSQL database.
 *
 * The provider is a fake. No network call is made and no message is sent.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { EmailProviderError } from "@/lib/email/provider";
import { deliverNewOrderNotice, runEmailOutbox } from "@/lib/email/new-order-notice";
import { noticeIdempotencyKey } from "@/lib/email/outbox-policy";
import {
  claimOrderEmailNotice,
  expireProcessingClaims,
  insertOrderEmailNotice,
  listNoticesAwaitingReview,
  orderEmailNoticeTableExists,
  readOrderEmailNotice,
} from "@/lib/email/outbox-store";
import { placeOrder } from "@/modules/storefront/checkout";
import { assertIsolatedConnection, marker } from "./fixtures";

const EXECUTE = process.env.NAX_EXECUTE_POSTGRES_INTEGRATION === "1";

const owned = {
  orders: [] as string[],
  customers: [] as string[],
  carts: [] as string[],
  products: [] as string[],
  storefront: [] as string[],
  suppliers: [] as string[],
};

describe.skipIf(!EXECUTE)("new order email notices", () => {
  const staff: Array<{
    id: string;
    agentStatus: string;
    currentTask: string | null;
    lastSeenAt: Date | null;
  }> = [];
  let tableReady = false;

  beforeAll(async () => {
    await assertIsolatedConnection();
    const employees = await prisma.employee.findMany({
      where: { role: "customer_operations" },
      select: { id: true, agentStatus: true, currentTask: true, lastSeenAt: true },
    });
    staff.push(...employees);
    tableReady = await orderEmailNoticeTableExists();
  });

  afterAll(async () => {
    if (tableReady && owned.orders.length > 0) {
      for (const orderId of owned.orders) {
        await prisma.$executeRaw`DELETE FROM "OrderEmailNotice" WHERE "orderId" = ${orderId}`;
      }
    }
    if (owned.orders.length > 0) {
      await prisma.auditLog.deleteMany({ where: { orderId: { in: owned.orders } } });
      await prisma.notification.deleteMany({ where: { orderId: { in: owned.orders } } });
      await prisma.task.deleteMany({ where: { orderId: { in: owned.orders } } });
      await prisma.payment.deleteMany({ where: { orderId: { in: owned.orders } } });
      await prisma.approval.deleteMany({ where: { orderId: { in: owned.orders } } });
      await prisma.order.deleteMany({ where: { id: { in: owned.orders } } });
    }
    if (owned.carts.length > 0) {
      await prisma.cartItem.deleteMany({ where: { cartId: { in: owned.carts } } });
      await prisma.cart.deleteMany({ where: { id: { in: owned.carts } } });
    }
    if (owned.storefront.length > 0) {
      await prisma.storefrontProduct.deleteMany({ where: { id: { in: owned.storefront } } });
    }
    if (owned.products.length > 0) {
      await prisma.product.deleteMany({ where: { id: { in: owned.products } } });
    }
    if (owned.suppliers.length > 0) {
      await prisma.supplier.deleteMany({ where: { id: { in: owned.suppliers } } });
    }
    if (owned.customers.length > 0) {
      await prisma.customer.deleteMany({
        where: { id: { in: owned.customers }, email: { endsWith: "@isolated-test.invalid" } },
      });
    }
    if (owned.orders.length === 0) return;
    for (const employee of staff) {
      await prisma.employee.update({
        where: { id: employee.id },
        data: {
          agentStatus: employee.agentStatus,
          currentTask: employee.currentTask,
          lastSeenAt: employee.lastSeenAt,
        },
      });
    }
  });

  async function placeIsolatedOrder() {
    const tag = marker();
    const supplier = await prisma.supplier.create({
      data: { name: `Iso ${tag}`, baseUrl: `internal://isotest-${tag}` },
    });
    owned.suppliers.push(supplier.id);
    const columns = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'Product'
    `;
    const fields = new Set(columns.map((column) => column.column_name));
    const productId = `iso_${tag.replace(/[^a-zA-Z0-9]/g, "").slice(-24)}`;
    if (fields.has("durationDays")) {
      const product = await prisma.product.create({
        data: {
          supplierId: supplier.id,
          name: "Supplier internal name",
          sku: `ISO-${tag}`,
          category: "Subscription",
          unitPrice: "0.00",
          currency: "SAR",
          durationDays: 30,
          maxConcurrentSessions: 1,
        },
      });
      owned.products.push(product.id);
    } else {
      await prisma.$executeRaw`
        INSERT INTO "Product"
          ("id", "supplierId", "name", "sku", "category", "unitPrice", "currency", "active", "createdAt", "updatedAt")
        VALUES
          (${productId}, ${supplier.id}, 'Supplier internal name', ${`ISO-${tag}`}, 'Subscription', 0, 'SAR', true, NOW(), NOW())
      `;
      owned.products.push(productId);
    }
    const linkedProductId = owned.products[owned.products.length - 1]!;
    const storefront = await prisma.storefrontProduct.create({
      data: {
        productId: linkedProductId,
        slug: `iso-${tag}`,
        title: "Iso package",
        category: "Subscription",
        sellingPrice: "25.00",
        currency: "SAR",
        productType: "manual",
        inStock: true,
        active: true,
      },
    });
    owned.storefront.push(storefront.id);
    const cart = await prisma.cart.create({ data: { token: tag } });
    owned.carts.push(cart.id);
    await prisma.cartItem.create({
      data: { cartId: cart.id, storefrontItemId: storefront.id, quantity: 1 },
    });
    const input = {
      name: "Iso Test",
      email: `${tag}@isolated-test.invalid`,
      paymentMethod: "urpay" as const,
    };
    const first = await placeOrder(cart.token, input);
    const second = await placeOrder(cart.token, input);
    owned.orders.push(first.orderId);
    const customer = await prisma.order.findUnique({
      where: { id: first.orderId },
      select: { customerId: true },
    });
    if (customer) owned.customers.push(customer.customerId);
    return { first, second, email: input.email };
  }

  async function releaseBackoff(orderId: string) {
    await prisma.$executeRaw`
      UPDATE "OrderEmailNotice"
      SET "nextAttemptAt" = NOW() - INTERVAL '1 second', "updatedAt" = NOW()
      WHERE "orderId" = ${orderId} AND "kind" = 'order_created'
    `;
  }

  function countingProvider(orderId: string, calls: { count: number }, behavior: "accept" | "rate" | "lost" | "auth") {
    return {
      name: "resend" as const,
      send: async (message: { idempotencyKey: string; html: string; text: string }) => {
        if (message.idempotencyKey === noticeIdempotencyKey(orderId)) calls.count += 1;
        if (behavior === "rate") throw new EmailProviderError("rate limited", 429, "rejected");
        if (behavior === "lost") throw new EmailProviderError("socket closed after accept", null, "uncertain");
        if (behavior === "auth") throw new EmailProviderError("provider rejected the key", 401, "rejected");
        return { messageId: "msg_isolated_recovered" };
      },
    };
  }

  it("records one pending notice and does not call a provider while email is disabled", async (ctx) => {
    if (!tableReady) ctx.skip();
    const { first, second, email } = await placeIsolatedOrder();
    expect(second.orderId).toBe(first.orderId);
    const notice = await readOrderEmailNotice(first.orderId);
    expect(notice?.status).toBe("pending");
    expect(notice?.attempts).toBe(0);
    expect(notice?.failureReason ?? "").not.toContain(first.accessCode);
    expect(notice?.failureReason ?? "").not.toContain(email);
    expect(await prisma.notification.count({ where: { orderId: first.orderId, event: "order_created" } })).toBe(0);
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: first.orderId } });
    expect(payment.status).toBe("UNPAID");
    expect(await prisma.approval.count({ where: { orderId: first.orderId } })).toBe(0);
    expect(await prisma.emailDispatch.count({ where: { orderId: first.orderId } })).toBe(0);
  });

  it("records a failed attempt, then sent only after the provider confirms one message", async (ctx) => {
    if (!tableReady) ctx.skip();
    const { first } = await placeIsolatedOrder();
    let calls = 0;
    const failed = await deliverNewOrderNotice(first.orderId, {
      baseUrl: "https://admin.example",
      provider: {
        name: "resend",
        send: async () => {
          calls += 1;
          throw new EmailProviderError("mailbox rejected the notice", 429, "rejected");
        },
      },
    });
    expect(failed.sent).toBe(false);
    expect(failed.status).toBe("failed");
    const waiting = await readOrderEmailNotice(first.orderId);
    const delay = (waiting?.nextAttemptAt?.getTime() ?? 0) - Date.now();
    expect(delay).toBeGreaterThan(45_000);
    expect(delay).toBeLessThan(75_000);
    await releaseBackoff(first.orderId);

    let rendered = "";
    const sent = await deliverNewOrderNotice(first.orderId, {
      baseUrl: "https://admin.example",
      provider: {
        name: "resend",
        send: async (message) => {
          calls += 1;
          expect(message.idempotencyKey).toBe(noticeIdempotencyKey(first.orderId));
          rendered = `${message.html}\n${message.text}`;
          return { messageId: "msg_isolated_1" };
        },
      },
    });
    expect(sent).toEqual({ status: "sent", sent: true });
    const again = await deliverNewOrderNotice(first.orderId, {
      baseUrl: "https://admin.example",
      provider: {
        name: "resend",
        send: async () => {
          calls += 1;
          return { messageId: "msg_isolated_2" };
        },
      },
    });
    expect(again.sent).toBe(true);
    expect(calls).toBe(2);

    const notice = await readOrderEmailNotice(first.orderId);
    expect(notice?.status).toBe("sent");
    expect(notice?.attempts).toBe(2);
    expect(notice?.providerMessageId).toBe("msg_isolated_1");
    expect(rendered).toContain('dir="rtl"');
    expect(rendered).toContain('dir="ltr"');
    expect(rendered).toContain(first.reference);
    expect(rendered).toContain("Iso Test");
    expect(rendered).toContain("Iso package");
    expect(rendered).toContain("UNPAID");
    expect(rendered).toContain(`https://admin.example/orders/${first.orderId}`);
    expect(rendered).not.toContain(first.accessCode);
    expect(rendered).not.toContain("pglo:");
    expect(rendered).not.toContain("token=");
    expect(rendered).not.toContain("Supplier internal name");
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: first.orderId } });
    expect(payment.status).toBe("UNPAID");
    expect(await prisma.approval.count({ where: { orderId: first.orderId } })).toBe(0);
  });

  it("does not retry when the provider does not confirm a message id", async (ctx) => {
    if (!tableReady) ctx.skip();
    const { first } = await placeIsolatedOrder();
    let calls = 0;
    const provider = {
      name: "resend" as const,
      send: async () => {
        calls += 1;
        return { messageId: "  " };
      },
    };
    const firstTry = await deliverNewOrderNotice(first.orderId, { baseUrl: "https://admin.example", provider });
    const secondTry = await deliverNewOrderNotice(first.orderId, { baseUrl: "https://admin.example", provider });
    expect(firstTry.sent).toBe(false);
    expect(firstTry.status).toBe("uncertain");
    expect(secondTry.status).toBe("uncertain");
    expect(secondTry.sent).toBe(false);
    expect(calls).toBe(1);
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: first.orderId } });
    expect(payment.status).toBe("UNPAID");
  });

  it("keeps one row when two inserts race, and a second checkout does not add another", async (ctx) => {
    if (!tableReady) ctx.skip();
    const { first, second } = await placeIsolatedOrder();
    expect(second.orderId).toBe(first.orderId);
    await prisma.$executeRaw`DELETE FROM "OrderEmailNotice" WHERE "orderId" = ${first.orderId}`;
    const raced = await Promise.all([
      prisma.$transaction((tx) => insertOrderEmailNotice(tx, { orderId: first.orderId })),
      prisma.$transaction((tx) => insertOrderEmailNotice(tx, { orderId: first.orderId })),
    ]);
    expect(raced.filter((row) => row.created)).toHaveLength(1);
    const again = await prisma.$transaction((tx) => insertOrderEmailNotice(tx, { orderId: first.orderId }));
    expect(again.created).toBe(false);
    const rows = await prisma.$queryRaw<Array<{ count: number }>>`
      SELECT COUNT(*)::int AS count FROM "OrderEmailNotice"
      WHERE "orderId" = ${first.orderId} AND "kind" = 'order_created'
    `;
    expect(Number(rows[0]?.count)).toBe(1);
  });

  it("sends a pending notice on a later pass and leaves the payment unpaid", async (ctx) => {
    if (!tableReady) ctx.skip();
    const { first } = await placeIsolatedOrder();
    const before = await readOrderEmailNotice(first.orderId);
    expect(before).toMatchObject({ status: "pending", attempts: 0, claimId: null });
    const calls = { count: 0 };
    const sent = await deliverNewOrderNotice(first.orderId, {
      baseUrl: "https://admin.example",
      provider: countingProvider(first.orderId, calls, "accept"),
    });
    expect(sent).toEqual({ status: "sent", sent: true });
    expect(calls.count).toBe(1);
    const notice = await readOrderEmailNotice(first.orderId);
    expect(notice?.providerMessageId).toBe("msg_isolated_recovered");
    expect(notice?.failureReason ?? "").not.toContain(first.accessCode);
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: first.orderId } });
    expect(payment.status).toBe("UNPAID");
  });

  it("does not let two workers send the same notice", async (ctx) => {
    if (!tableReady) ctx.skip();
    const { first } = await placeIsolatedOrder();
    let calls = 0;
    const provider = {
      name: "resend" as const,
      send: async () => {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 50));
        return { messageId: "msg_isolated_once" };
      },
    };
    const [left, right] = await Promise.all([
      deliverNewOrderNotice(first.orderId, { baseUrl: "https://admin.example", provider }),
      deliverNewOrderNotice(first.orderId, { baseUrl: "https://admin.example", provider }),
    ]);
    expect(calls).toBe(1);
    expect(left.sent || right.sent).toBe(true);
    const notice = await readOrderEmailNotice(first.orderId);
    expect(notice?.status).toBe("sent");
    expect(notice?.attempts).toBe(1);
    expect(notice?.providerMessageId).toBe("msg_isolated_once");
  });

  it("moves an expired claim to uncertain and does not send it", async (ctx) => {
    if (!tableReady) ctx.skip();
    const { first } = await placeIsolatedOrder();
    const claimed = await claimOrderEmailNotice(first.orderId);
    expect(claimed?.status).toBe("processing");
    await prisma.$executeRaw`
      UPDATE "OrderEmailNotice"
      SET "claimedAt" = NOW() - INTERVAL '3 minutes', "updatedAt" = NOW()
      WHERE "id" = ${claimed!.id}
    `;
    const recovered = await expireProcessingClaims();
    expect(recovered).toBeGreaterThanOrEqual(1);
    let calls = 0;
    const second = await deliverNewOrderNotice(first.orderId, {
      baseUrl: "https://admin.example",
      provider: {
        name: "resend",
        send: async () => {
          calls += 1;
          return { messageId: "msg_should_not_exist" };
        },
      },
    });
    expect(calls).toBe(0);
    expect(second.status).toBe("uncertain");
    expect(second.sent).toBe(false);
    const review = await listNoticesAwaitingReview(100);
    expect(review.some((row) => row.orderId === first.orderId && row.status === "uncertain")).toBe(true);
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: first.orderId } });
    expect(payment.status).toBe("UNPAID");
  });

  it("stops after three rate-limit attempts and does not send a fourth", async (ctx) => {
    if (!tableReady) ctx.skip();
    const { first } = await placeIsolatedOrder();
    const calls = { count: 0 };
    const provider = countingProvider(first.orderId, calls, "rate");
    const firstTry = await deliverNewOrderNotice(first.orderId, { baseUrl: "https://admin.example", provider });
    expect(firstTry.status).toBe("failed");
    await releaseBackoff(first.orderId);
    const secondTry = await deliverNewOrderNotice(first.orderId, { baseUrl: "https://admin.example", provider });
    expect(secondTry.status).toBe("failed");
    await releaseBackoff(first.orderId);
    const thirdTry = await deliverNewOrderNotice(first.orderId, { baseUrl: "https://admin.example", provider });
    expect(thirdTry.status).toBe("dead_letter");
    const fourth = await deliverNewOrderNotice(first.orderId, { baseUrl: "https://admin.example", provider });
    expect(fourth.status).toBe("dead_letter");
    expect(fourth.sent).toBe(false);
    expect(calls.count).toBe(3);
    const notice = await readOrderEmailNotice(first.orderId);
    expect(notice?.attempts).toBe(3);
    expect(notice?.nextAttemptAt).toBeNull();
  });

  it("does not retry an authentication rejection", async (ctx) => {
    if (!tableReady) ctx.skip();
    const { first } = await placeIsolatedOrder();
    const calls = { count: 0 };
    const provider = countingProvider(first.orderId, calls, "auth");
    const firstTry = await deliverNewOrderNotice(first.orderId, { baseUrl: "https://admin.example", provider });
    const secondTry = await deliverNewOrderNotice(first.orderId, { baseUrl: "https://admin.example", provider });
    expect(firstTry.status).toBe("dead_letter");
    expect(secondTry.status).toBe("dead_letter");
    expect(calls.count).toBe(1);
  });

  it("keeps a lost provider response uncertain and does not send again", async (ctx) => {
    if (!tableReady) ctx.skip();
    const { first } = await placeIsolatedOrder();
    const calls = { count: 0 };
    const provider = countingProvider(first.orderId, calls, "lost");
    const lost = await deliverNewOrderNotice(first.orderId, { baseUrl: "https://admin.example", provider });
    const again = await deliverNewOrderNotice(first.orderId, { baseUrl: "https://admin.example", provider });
    expect(lost.status).toBe("uncertain");
    expect(again.status).toBe("uncertain");
    expect(again.sent).toBe(false);
    expect(calls.count).toBe(1);
    const notice = await readOrderEmailNotice(first.orderId);
    expect(notice?.providerMessageId).toBeNull();
    expect(notice?.failureReason ?? "").not.toContain(first.accessCode);
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: first.orderId } });
    expect(payment.status).toBe("UNPAID");
  });

  it("lets the scheduler send one due notice without touching an uncertain row", async (ctx) => {
    if (!tableReady) ctx.skip();
    const held = await placeIsolatedOrder();
    const claimed = await claimOrderEmailNotice(held.first.orderId);
    expect(claimed?.id).toBeTruthy();
    await prisma.$executeRaw`
      UPDATE "OrderEmailNotice"
      SET "claimedAt" = NOW() - INTERVAL '3 minutes', "updatedAt" = NOW()
      WHERE "id" = ${claimed!.id}
    `;
    await expireProcessingClaims();
    const due = await placeIsolatedOrder();
    await prisma.$executeRaw`
      UPDATE "OrderEmailNotice"
      SET "nextAttemptAt" = NOW() + INTERVAL '1 day', "updatedAt" = NOW()
      WHERE "status" IN ('pending', 'failed') AND "orderId" <> ${due.first.orderId}
    `;
    try {
      const calls = { count: 0 };
      const result = await runEmailOutbox({
        baseUrl: "https://admin.example",
        limit: 5,
        provider: countingProvider(due.first.orderId, calls, "accept"),
      });
      expect(result.disabled).toBe(false);
      expect(calls.count).toBe(1);
      expect(result.processed).toBe(1);
      expect((await readOrderEmailNotice(due.first.orderId))?.status).toBe("sent");
      expect((await readOrderEmailNotice(held.first.orderId))?.status).toBe("uncertain");
    } finally {
      await prisma.$executeRaw`
        UPDATE "OrderEmailNotice"
        SET "nextAttemptAt" = NULL, "updatedAt" = NOW()
        WHERE "status" IN ('pending', 'failed') AND "nextAttemptAt" > NOW()
      `;
    }
  });
});
