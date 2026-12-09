/**
 * Subscription sale on the isolated PostgreSQL database.
 *
 * The customer, receipt and activation code are test fixtures. Nothing is
 * charged, and no email is sent.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { pngReceipt } from "../../tests/receipt-samples";
import { placePlanOrder } from "@/modules/storefront/plan-checkout";
import { addMoney, compareMoney } from "@/lib/money";
import { attachReceipt, assertCustomerOwnsOrder, submitTransferReport } from "@/lib/services/payment-service";
import { productProfitability } from "@/lib/services/reporting-service";
import {
  confirmSubscriptionPayment,
  deliverSubscription,
  markSubscriptionReady,
  retrySubscriptionEmail,
  saveSubscriptionDraft,
} from "@/lib/services/subscription-handoff";
import { assertIsolatedConnection, createEmployee, marker, removeCreatedFixtures } from "./fixtures";

const EXECUTE = process.env.NAX_EXECUTE_POSTGRES_INTEGRATION === "1";

describe.skipIf(!EXECUTE)("subscription sale", () => {
  let actorId = "";
  const createdOrderIds: string[] = [];
  const createdAccountIds: string[] = [];

  beforeAll(async () => {
    await assertIsolatedConnection();
    actorId = await createEmployee();
  });

  afterAll(async () => {
    if (createdOrderIds.length > 0) {
      await prisma.orderEmailNotice.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.subscriptionHandoff.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.activationCode.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.delivery.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.paymentReceipt.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.auditLog.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.notification.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.task.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.payment.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.approval.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.storefrontOrderItem.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.orderItem.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.orderTracking.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
    }
    if (createdAccountIds.length > 0) {
      await prisma.transferAccount.deleteMany({
        where: { id: { in: createdAccountIds }, name: { startsWith: "ISOTEST " } },
      });
    }
    await prisma.customer.deleteMany({
      where: { email: { endsWith: "@isolated-test.invalid" }, name: "Iso Subscription" },
    });
    await removeCreatedFixtures();
    await prisma.$disconnect();
  });

  it("places an order, stores a receipt, confirms payment, and delivers one typed code", async () => {
    const tag = marker();
    const account = await prisma.transferAccount.create({
      data: {
        name: `ISOTEST ${tag}`,
        accountHolder: "Iso Test",
        bankName: "Iso Bank",
        iban: "SA0000000000000000000000",
        instructions: "Isolated test transfer. Not a real account.",
        active: true,
      },
    });
    createdAccountIds.push(account.id);

    const placed = await placePlanOrder({
      name: "Iso Subscription",
      email: `${tag}@isolated-test.invalid`,
      phone: "0500000000",
      planId: "daily",
      paymentMethodId: account.id,
      idempotencyKey: tag,
    });
    createdOrderIds.push(placed.orderId);
    expect(placed.totalAmount).toBe("25.00");
    expect(placed.created).toBe(true);

    const replay = await placePlanOrder({
      name: "Iso Subscription",
      email: `${tag}@isolated-test.invalid`,
      phone: "0500000000",
      planId: "daily",
      paymentMethodId: account.id,
      idempotencyKey: tag,
    });
    expect(replay.orderId).toBe(placed.orderId);
    expect(replay.created).toBe(false);

    const notice = await prisma.orderEmailNotice.findFirst({ where: { orderId: placed.orderId } });
    expect(notice?.status).toBe("pending");
    const panel = await prisma.notification.findFirst({
      where: { orderId: placed.orderId, event: "order_placed" },
    });
    expect(panel?.summary).toContain(placed.reference);

    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: placed.orderId } });
    await submitTransferReport({
      orderId: placed.orderId,
      provider: "bank_transfer",
      amount: 25,
      transferReference: `ISOTEST-${tag}`,
    });
    await attachReceipt(payment.id, {
      buffer: pngReceipt,
      filename: "isotest-receipt.png",
      contentType: "image/png",
    });

    await confirmSubscriptionPayment({
      orderId: placed.orderId,
      actorId,
      bankReference: `ISOTEST-${tag}`,
      reason: "Isolated test confirmation. Not a real transfer.",
    });
    const approved = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } });
    expect(approved.status).toBe("PAYMENT_APPROVED");

    const code = `ISOTEST-CODE-${tag}`;
    await saveSubscriptionDraft({
      orderId: placed.orderId,
      actorId,
      body: {
        activationCode: code,
        activationMethod: "Paste the isolated test code",
        instructions: "This is an isolated test instruction.",
      },
    });
    await markSubscriptionReady({ orderId: placed.orderId, actorId });
    const delivery = await deliverSubscription({ orderId: placed.orderId, actorId });
    expect(delivery.emailStatus).toBe("disabled");

    const stored = await prisma.subscriptionHandoff.findUniqueOrThrow({ where: { orderId: placed.orderId } });
    expect(stored.activationCode).toBe(code);
    expect(stored.status).toBe("delivered");
    const again = await retrySubscriptionEmail({ orderId: placed.orderId, actorId });
    expect(again.emailStatus).toBe("disabled");
    const still = await prisma.subscriptionHandoff.findUniqueOrThrow({ where: { orderId: placed.orderId } });
    expect(still.activationCode).toBe(code);
    const delivered = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } });
    expect(delivered.status).toBe("DELIVERED");
    await expect(deliverSubscription({ orderId: placed.orderId, actorId })).rejects.toThrow(/already has a delivery/);

    await expect(assertCustomerOwnsOrder(placed.orderId, "WRONG-CODE")).rejects.toThrow(/could not be confirmed/);
    await expect(assertCustomerOwnsOrder(placed.orderId, placed.accessCode)).resolves.toBeUndefined();

    const range = { from: new Date("2020-01-01T00:00:00.000Z"), to: new Date("2100-01-01T00:00:00.000Z") };
    const paidOrder = await prisma.order.findUniqueOrThrow({
      where: { id: placed.orderId },
      include: {
        payments: { select: { status: true } },
        items: { select: { unitPrice: true, product: { select: { sku: true } } } },
      },
    });
    const beforeUnpaid = await productProfitability(range);
    const paidRow = beforeUnpaid.find((row) => row.sku === paidOrder.items[0]?.product.sku);
    expect(paidRow?.costStatus).toBe("NOT_RECORDED");
    expect(paidRow?.profit).toBeNull();
    expect(paidRow?.marginPercent).toBeNull();
    expect(paidRow?.cost).toBeNull();
    expect(compareMoney(paidRow?.revenue ?? "0.00", "25.00")).not.toBe(-1);

    const unpaid = await placePlanOrder({
      name: "Iso Subscription",
      email: `${tag}-unpaid@isolated-test.invalid`,
      phone: "0500000001",
      planId: "daily",
      paymentMethodId: account.id,
      idempotencyKey: `${tag}-unpaid`,
    });
    createdOrderIds.push(unpaid.orderId);
    const afterUnpaid = await productProfitability(range);
    const mixed = afterUnpaid.find((row) => row.sku === "nax-claude-daily");
    expect(mixed?.revenue).toBe(paidRow?.revenue);
    expect(mixed?.pendingAmount).toBe(addMoney(paidRow?.pendingAmount ?? "0.00", "25.00"));
    expect(mixed?.profit).toBeNull();

    const deliveriesBefore = await prisma.delivery.count({ where: { orderId: placed.orderId } });
    const codesBefore = await prisma.activationCode.count({ where: { orderId: placed.orderId } });
    await prisma.subscriptionHandoff.update({
      where: { orderId: placed.orderId },
      data: { emailStatus: "pending", emailFailure: "Stopped before the provider result was stored." },
    });
    const recovered = await retrySubscriptionEmail({ orderId: placed.orderId, actorId });
    expect(recovered.emailStatus).toBe("disabled");
    expect(await prisma.delivery.count({ where: { orderId: placed.orderId } })).toBe(deliveriesBefore);
    expect(await prisma.activationCode.count({ where: { orderId: placed.orderId } })).toBe(codesBefore);
    const recoveredHandoff = await prisma.subscriptionHandoff.findUniqueOrThrow({
      where: { orderId: placed.orderId },
    });
    expect(recoveredHandoff.activationCode).toBe(code);
    expect(recoveredHandoff.status).toBe("delivered");
  });
});
