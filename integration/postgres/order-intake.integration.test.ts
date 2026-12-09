/**
 * Order intake against the isolated PostgreSQL database.
 *
 * The test creates its own rows and deletes those rows. It does not use the
 * application database.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { completeTask } from "@/lib/services/task-service";
import { syncEmployeeDuty, ensureOrderIntakeTask } from "@/lib/workflow/order-intake";
import { placeOrder } from "@/modules/storefront/checkout";
import { assertIsolatedConnection, created, marker, removeCreatedFixtures } from "./fixtures";

const EXECUTE = process.env.NAX_EXECUTE_POSTGRES_INTEGRATION === "1";

const owned = {
  orders: [] as string[],
  customers: [] as string[],
  carts: [] as string[],
  products: [] as string[],
  storefront: [] as string[],
  suppliers: [] as string[],
};

describe.skipIf(!EXECUTE)("order intake", () => {
  const borrowed: {
    id: string;
    agentStatus: string;
    currentTask: string | null;
    lastSeenAt: Date | null;
  } | null = { id: "", agentStatus: "offline", currentTask: null, lastSeenAt: null };
  let reviewerId: string | null = null;
  let reviewerIsOnly = false;

  beforeAll(async () => {
    await assertIsolatedConnection();
    const reviewers = await prisma.employee.findMany({
      where: { role: "customer_operations" },
      select: { id: true, agentStatus: true, currentTask: true, lastSeenAt: true },
      orderBy: { id: "asc" },
    });
    if (reviewers.length === 0) {
      const employee = await prisma.employee.create({
        data: { name: "Iso Test", role: "customer_operations", title: "Isolated test" },
      });
      created.employees.push(employee.id);
      reviewerId = employee.id;
      reviewerIsOnly = true;
    } else if (reviewers.length === 1) {
      reviewerId = reviewers[0]!.id;
      reviewerIsOnly = true;
      borrowed!.id = reviewers[0]!.id;
      borrowed!.agentStatus = reviewers[0]!.agentStatus;
      borrowed!.currentTask = reviewers[0]!.currentTask;
      borrowed!.lastSeenAt = reviewers[0]!.lastSeenAt;
    }
  });

  afterAll(async () => {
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
    if (borrowed?.id) {
      await prisma.employee.update({
        where: { id: borrowed.id },
        data: {
          agentStatus: borrowed.agentStatus,
          currentTask: borrowed.currentTask,
          lastSeenAt: borrowed.lastSeenAt,
        },
      });
    }
    await removeCreatedFixtures();
    await prisma.$disconnect();
  });

  it("creates one review task for a new order and does not duplicate it", async () => {
    const tag = marker();
    const supplier = await prisma.supplier.create({
      data: { name: `Iso ${tag}`, baseUrl: `internal://isotest-${tag}` },
    });
    owned.suppliers.push(supplier.id);
    const productColumns = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'Product'
    `;
    const productFields = new Set(productColumns.map((column) => column.column_name));
    const productId = `iso_${tag.replace(/[^a-zA-Z0-9]/g, "").slice(-24)}`;
    if (productFields.has("durationDays")) {
      const product = await prisma.product.create({
        data: {
          supplierId: supplier.id,
          name: "Iso package",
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
          (${productId}, ${supplier.id}, 'Iso package', ${`ISO-${tag}`}, 'Subscription', 0, 'SAR', true, NOW(), NOW())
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

    expect(second.orderId).toBe(first.orderId);
    expect(second.reference).toBe(first.reference);

    const order = await prisma.order.findUnique({ where: { id: first.orderId } });
    expect(order?.status).toBe("AWAITING_CUSTOMER_PAYMENT");

    const tasks = await prisma.task.findMany({ where: { orderId: first.orderId } });
    expect(tasks).toHaveLength(1);
    expect(tasks[0]?.kind).toBe("review_order");
    expect(tasks[0]?.startedAt).toBeNull();
    expect(tasks[0]?.completedAt).toBeNull();

    const payments = await prisma.payment.findMany({ where: { orderId: first.orderId } });
    expect(payments).toHaveLength(1);
    expect(payments[0]?.status).toBe("UNPAID");
    expect(await prisma.approval.count({ where: { orderId: first.orderId } })).toBe(0);

    if (reviewerIsOnly && reviewerId) {
      expect(tasks[0]?.employeeId).toBe(reviewerId);
      expect(tasks[0]?.status).toBe("assigned");
      const employee = await prisma.employee.findUnique({ where: { id: reviewerId } });
      expect(employee?.agentStatus).toBe("waiting");
      expect(employee?.agentStatus).not.toBe("working");
      expect(employee?.currentTask).toContain(first.reference);
    } else {
      expect(tasks[0]?.employeeId).toBeNull();
      expect(tasks[0]?.status).toBe("pending");
    }

    const replay = await prisma.$transaction((tx) =>
      ensureOrderIntakeTask(tx, { orderId: first.orderId, reference: first.reference }),
    );
    expect(replay.created).toBe(false);
    expect(replay.taskId).toBe(tasks[0]?.id);
    expect(await prisma.task.count({ where: { orderId: first.orderId } })).toBe(1);
  });

  it("leaves the task unassigned when the review role is not unique", async () => {
    const extra = await prisma.employee.create({
      data: { name: "Iso Test", role: "customer_operations", title: "Isolated test" },
    });
    created.employees.push(extra.id);
    try {
      const tag = marker();
      const customer = await prisma.customer.create({
        data: { name: "Iso Test", email: `${tag}@isolated-test.invalid` },
      });
      owned.customers.push(customer.id);
      const order = await prisma.order.create({
        data: {
          reference: `ISOTEST-${tag}`,
          customerId: customer.id,
          status: "AWAITING_CUSTOMER_PAYMENT",
          totalAmount: "25.00",
          currency: "SAR",
          payments: {
            create: { provider: "urpay", amount: "25.00", currency: "SAR", status: "UNPAID" },
          },
        },
      });
      owned.orders.push(order.id);

      const intake = await prisma.$transaction((tx) =>
        ensureOrderIntakeTask(tx, { orderId: order.id, reference: order.reference }),
      );
      const task = await prisma.task.findUnique({ where: { id: intake.taskId } });
      expect(intake.created).toBe(true);
      expect(task?.employeeId).toBeNull();
      expect(task?.status).toBe("pending");
      expect(await prisma.approval.count({ where: { orderId: order.id } })).toBe(0);
      const payment = await prisma.payment.findFirst({ where: { orderId: order.id } });
      expect(payment?.status).toBe("UNPAID");
    } finally {
      await prisma.employee.deleteMany({ where: { id: extra.id, name: "Iso Test" } });
    }
  });

  it("returns an employee with no open task to idle and never calls that working", async () => {
    const employee = await prisma.employee.create({
      data: {
        name: "Iso Test",
        role: "finance",
        title: "Isolated test",
        agentStatus: "working",
        currentTask: "phantom",
      },
    });
    created.employees.push(employee.id);
    await syncEmployeeDuty(employee.id);
    const stored = await prisma.employee.findUnique({ where: { id: employee.id } });
    expect(stored?.agentStatus).toBe("idle");
    expect(stored?.currentTask).toBeNull();
  });

  it("returns the reviewer to idle after the intake task is completed", async () => {
    if (!reviewerIsOnly || !reviewerId) return;
    const task = await prisma.task.findFirst({
      where: { employeeId: reviewerId, kind: "review_order", status: "assigned" },
      orderBy: { createdAt: "desc" },
    });
    if (!task) {
      throw new Error("The intake task was not stored.");
    }
    const others = await prisma.task.count({
      where: {
        employeeId: reviewerId,
        id: { not: task.id },
        status: { in: ["pending", "assigned", "in_progress", "blocked"] },
      },
    });
    await completeTask(task.id, { result: "Intake recorded. Payment was not approved." });
    if (others === 0) {
      const employee = await prisma.employee.findUnique({ where: { id: reviewerId } });
      expect(employee?.agentStatus).toBe("idle");
      expect(employee?.currentTask).toBeNull();
    }
    const stored = await prisma.task.findUnique({ where: { id: task.id } });
    expect(stored?.status).toBe("completed");
    expect(stored?.completedAt).toBeTruthy();
    const order = await prisma.order.findUnique({ where: { id: task.orderId ?? "" } });
    expect(order?.status).toBe("AWAITING_CUSTOMER_PAYMENT");
  });
});
