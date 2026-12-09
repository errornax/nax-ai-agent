/**
 * Real PostgreSQL indexes, foreign keys, decimals, defaults, and rollback.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { moneyString } from "@/lib/money";
import { applyApprovalGate } from "@/lib/services/order-service";
import {
  assertIsolatedConnection,
  createEmployee,
  createOrder,
  created,
  marker,
  removeCreatedFixtures,
} from "./fixtures";

const EXECUTE = process.env.NAX_EXECUTE_POSTGRES_INTEGRATION === "1";

describe.skipIf(!EXECUTE)("PostgreSQL constraints", () => {
  beforeAll(assertIsolatedConnection);
  afterAll(async () => {
    await removeCreatedFixtures();
    await prisma.$disconnect();
  });

  it("allows one approved gate and rejects a second approved row", async () => {
    const employeeId = await createEmployee();
    const order = await createOrder("AWAITING_ADMIN_APPROVAL");
    const results = await Promise.allSettled([
      prisma.approval.create({
        data: { orderId: order.id, stage: "payment_approval", status: "approved", actorId: employeeId },
      }),
      prisma.approval.create({
        data: { orderId: order.id, stage: "payment_approval", status: "approved", actorId: employeeId },
      }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(await prisma.approval.count({ where: { orderId: order.id, stage: "payment_approval", status: "approved" } })).toBe(1);

    const serviceOrder = await createOrder("AWAITING_ADMIN_APPROVAL");
    const decisions = await Promise.allSettled([
      applyApprovalGate(serviceOrder.id, "payment_approval", employeeId, "first"),
      applyApprovalGate(serviceOrder.id, "payment_approval", employeeId, "second"),
    ]);
    expect(decisions.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(decisions.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(await prisma.approval.count({ where: { orderId: serviceOrder.id, status: "approved" } })).toBe(1);
    expect((await prisma.order.findUnique({ where: { id: serviceOrder.id } }))?.status).toBe("PAYMENT_APPROVED");
  });

  it("rejects a payment whose order does not exist and keeps the surrounding transaction empty", async () => {
    const tag = marker();
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.auditLog.create({
          data: {
            entityType: "Payment",
            entityId: tag,
            action: "isotest.fk",
            detail: "{}",
          },
        });
        await tx.payment.create({
          data: {
            orderId: "missing-order",
            provider: "urpay",
            amount: "10.00",
            currency: "SAR",
            status: "UNPAID",
          },
        });
      }),
    ).rejects.toThrow();
    expect(await prisma.auditLog.count({ where: { entityId: tag, action: "isotest.fk" } })).toBe(0);
    expect(await prisma.payment.count({ where: { orderId: "missing-order" } })).toBe(0);
  });

  it("stores decimal scale, defaults, and nulls as declared", async () => {
    const columns = await prisma.$queryRaw<Array<{ column_name: string; numeric_precision: number; numeric_scale: number }>>`
      SELECT column_name, numeric_precision, numeric_scale
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'Order'
        AND column_name IN ('totalAmount', 'expectedAmount')
      ORDER BY column_name
    `;
    expect(columns).toEqual([
      { column_name: "expectedAmount", numeric_precision: 14, numeric_scale: 2 },
      { column_name: "totalAmount", numeric_precision: 14, numeric_scale: 2 },
    ]);
    const margin = await prisma.$queryRaw<Array<{ numeric_precision: number; numeric_scale: number }>>`
      SELECT numeric_precision, numeric_scale
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'PurchaseRequest' AND column_name = 'marginPercent'
    `;
    expect(margin[0]).toEqual({ numeric_precision: 7, numeric_scale: 4 });

    const tag = marker();
    const customer = await prisma.customer.create({
      data: { name: "Iso Test", email: `${tag}@isolated-test.invalid` },
    });
    created.customers.push(customer.id);
    expect(customer.locale).toBe("ar");
    expect(customer.status).toBe("active");
    const order = await prisma.order.create({
      data: {
        reference: `ISOTEST-${tag}`,
        customerId: customer.id,
        totalAmount: "10.10",
        currency: "SAR",
      },
    });
    created.orders.push(order.id);
    expect(order.expectedAmount).toBeNull();
    expect(order.status).toBe("NEW_ORDER");
    expect(moneyString(order.totalAmount)).toBe("10.10");
  });

  it("rejects a duplicate customer email and rolls the transaction back", async () => {
    const tag = marker();
    const email = `${tag}@isolated-test.invalid`;
    const customer = await prisma.customer.create({ data: { name: "Iso Test", email } });
    created.customers.push(customer.id);
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.auditLog.create({
          data: { entityType: "Customer", entityId: customer.id, action: "isotest.unique", detail: "{}" },
        });
        await tx.customer.create({ data: { name: "Iso Test", email } });
      }),
    ).rejects.toThrow();
    expect(await prisma.customer.count({ where: { email } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { entityId: customer.id, action: "isotest.unique" } })).toBe(0);
  });
});
