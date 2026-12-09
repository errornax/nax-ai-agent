import { prisma } from "@/lib/prisma";
import { deleteReceiptObject } from "@/lib/receipts/store";

/**
 * Rows created by this run. Cleanup deletes only these ids, and only when
 * the order reference still carries the ISOTEST marker.
 */
export const created = {
  customers: [] as string[],
  orders: [] as string[],
  employees: [] as string[],
  suppliers: [] as string[],
  products: [] as string[],
  batches: [] as string[],
};

let sequence = 0;

export function marker(): string {
  sequence += 1;
  return `isotest-${Date.now()}-${sequence}`;
}

export async function assertIsolatedConnection(): Promise<void> {
  const url = process.env.DATABASE_URL ?? "";
  const parsed = new URL(url);
  if (parsed.hostname !== "127.0.0.1" || parsed.port !== "55432" || parsed.pathname !== "/nax_isolated_test") {
    throw new Error("Refusing to run outside the isolated local test database.");
  }

  const rows = await prisma.$queryRawUnsafe<Array<{ name: string; user_name: string; superuser: boolean }>>(
    `SELECT current_database() AS name,
           current_user AS user_name,
           (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS superuser`
  );
  const row = rows[0];
  if (!row || row.name !== "nax_isolated_test" || row.user_name !== "nax_isolated_test_role" || row.superuser) {
    throw new Error("The application connection is not the isolated non-superuser test role.");
  }
}

export async function createEmployee(): Promise<string> {
  const employee = await prisma.employee.create({
    data: { name: "Iso Test", role: "finance", title: "Isolated test" },
  });
  created.employees.push(employee.id);
  return employee.id;
}

export async function createOrder(status = "NEW_ORDER"): Promise<{ id: string; reference: string }> {
  const tag = marker();
  const customer = await prisma.customer.create({
    data: { name: "Iso Test", email: `${tag}@isolated-test.invalid` },
  });
  created.customers.push(customer.id);
  const order = await prisma.order.create({
    data: {
      reference: `ISOTEST-${tag}`,
      customerId: customer.id,
      status,
      totalAmount: "100.00",
      expectedAmount: "100.00",
      currency: "SAR",
    },
  });
  created.orders.push(order.id);
  return { id: order.id, reference: order.reference };
}

export async function createPayment(orderId: string, status = "AWAITING_TRANSFER"): Promise<string> {
  const payment = await prisma.payment.create({
    data: {
      orderId,
      provider: "urpay",
      amount: "100.00",
      currency: "SAR",
      status,
    },
  });
  return payment.id;
}

export async function removeCreatedFixtures(): Promise<void> {
  const orders = await prisma.order.findMany({
    where: { id: { in: created.orders }, reference: { startsWith: "ISOTEST-" } },
    select: { id: true },
  });
  const orderIds = orders.map((order) => order.id);
  if (orderIds.length > 0) {
    await prisma.auditLog.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.notification.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.task.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.ledgerEntry.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.bankTransaction.deleteMany({ where: { matchedOrderId: { in: orderIds } } });
    await prisma.bankTransaction.deleteMany({ where: { importBatchId: { in: created.batches } } });
    await prisma.priceChange.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.purchaseRequest.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.purchase.deleteMany({ where: { orderId: { in: orderIds } } });
    const receipts = await prisma.paymentReceipt.findMany({
      where: { orderId: { in: orderIds } },
      select: { storagePath: true },
    });
    for (const receipt of receipts) {
      await deleteReceiptObject(receipt.storagePath);
    }
    await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.approval.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  }
  if (created.batches.length > 0) {
    const batches = await prisma.importBatch.findMany({
      where: { id: { in: created.batches }, filename: { startsWith: "isotest-" } },
      select: { id: true },
    });
    const batchIds = batches.map((batch) => batch.id);
    if (batchIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { entityType: "ImportBatch", entityId: { in: batchIds }, orderId: null },
      });
      await prisma.bankTransaction.deleteMany({ where: { importBatchId: { in: batchIds } } });
      await prisma.importBatch.deleteMany({ where: { id: { in: batchIds } } });
    }
  }
  if (created.products.length > 0) {
    await prisma.product.deleteMany({ where: { id: { in: created.products } } });
  }
  if (created.suppliers.length > 0) {
    await prisma.supplier.deleteMany({ where: { id: { in: created.suppliers } } });
  }
  if (created.customers.length > 0) {
    await prisma.customer.deleteMany({
      where: { id: { in: created.customers }, email: { endsWith: "@isolated-test.invalid" } },
    });
  }
  if (created.employees.length > 0) {
    await prisma.employee.deleteMany({ where: { id: { in: created.employees }, name: "Iso Test" } });
  }
  created.customers.length = 0;
  created.orders.length = 0;
  created.employees.length = 0;
  created.suppliers.length = 0;
  created.products.length = 0;
  created.batches.length = 0;
}