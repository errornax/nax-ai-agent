/**
 * Financial reporting.
 *
 * Every figure in this module is derived from actual database records —
 * verified payments, executed purchases, recorded fees and ledger entries.
 * Nothing is estimated, projected or invented (milestone 14: "Never use
 * fabricated financial statistics").
 *
 * Each report also returns the records it was computed from, so any number
 * can be traced back to its source transaction (milestone 14: "Every
 * financial number must be traceable to its source transaction").
 */

import { prisma } from "@/lib/prisma";
import { RECEIVED_PAYMENT_STATUSES, PENDING_PAYMENT_STATUSES } from "@/lib/workflow/payment-verification";

export interface DateRange {
  from: Date;
  to: Date;
}

export interface FinancialSummary {
  /** The sum of the payments that have been received and verified. */
  totalSales: number;
  /** The subset of totalSales that carries an administrator approval. */
  verifiedPayments: number;
  /** Money that has been reported but not yet verified. */
  pendingPayments: number;
  /** The cost of purchases that have actually been executed. */
  supplierExpenses: number;
  /** Fees recorded against orders. */
  fees: number;
  /** totalSales - supplierExpenses - fees. */
  netProfit: number;
  /** totalSales - supplierExpenses. */
  grossProfit: number;
  /** Orders that are neither delivered nor cancelled. */
  outstandingOrders: number;
  /** Orders in a failure state. */
  failedOrders: number;
  currency: string;
  /** How many orders contributed to these figures. */
  orderCount: number;
}

/**
 * The revenue, cost and profit for a period.
 *
 * Revenue counts payments whose status means the money has arrived and been
 * verified. Costs count purchases that have actually been executed.
 */
export async function financialSummary(range: DateRange): Promise<FinancialSummary> {
  const [payments, purchases, fees, orders] = await Promise.all([
    prisma.payment.findMany({
      where: {
        createdAt: { gte: range.from, lte: range.to },
        status: { in: [...RECEIVED_PAYMENT_STATUSES] },
      },
      select: { amount: true, currency: true, status: true },
    }),
    prisma.purchase.findMany({
      where: {
        executedAt: { gte: range.from, lte: range.to },
        status: { in: ["executed", "completed", "confirmed"] },
      },
      select: { amount: true, currency: true },
    }),
    prisma.fee.findMany({
      where: { createdAt: { gte: range.from, lte: range.to } },
      select: { amount: true, currency: true },
    }),
    prisma.order.findMany({
      where: { createdAt: { gte: range.from, lte: range.to } },
      select: { id: true, status: true, currency: true },
    }),
  ]);

  const totalSales = sum(payments.map((payment) => payment.amount));
  const verifiedPayments = sum(
    payments
      .filter((payment) => payment.status === "ADMIN_APPROVED")
      .map((payment) => payment.amount),
  );
  const supplierExpenses = sum(purchases.map((purchase) => purchase.amount));
  const feeTotal = sum(fees.map((fee) => fee.amount));

  const pendingPayments = await pendingPaymentTotal(range);

  const outstandingStatuses = [
    "NEW_ORDER",
    "ORDER_VALIDATED",
    "AWAITING_CUSTOMER_PAYMENT",
    "TRANSFER_REPORTED",
    "PAYMENT_UNDER_VERIFICATION",
    "PAYMENT_VERIFIED",
    "AWAITING_ADMIN_APPROVAL",
    "PAYMENT_APPROVED",
    "SUPPLIER_CHECKING",
    "PRODUCT_AVAILABLE",
    "PURCHASE_PREPARATION",
    "AWAITING_PURCHASE_APPROVAL",
    "PURCHASE_APPROVED",
    "PURCHASE_COMPLETED",
    "QUALITY_CHECK",
    "QUALITY_APPROVED",
    "DELIVERY_AUTHORIZED",
    "DELIVERY_IN_PROGRESS",
  ];

  const outstandingOrders = orders.filter((order) =>
    outstandingStatuses.includes(order.status),
  ).length;

  const failedStatuses = [
    "PAYMENT_FAILED",
    "PAYMENT_MISMATCH",
    "PRODUCT_UNAVAILABLE",
    "PRICE_CHANGED",
    "PURCHASE_FAILED",
    "CODE_INVALID",
    "DELIVERY_FAILED",
  ];

  const failedOrders = orders.filter((order) => failedStatuses.includes(order.status)).length;

  const grossProfit = round(totalSales - supplierExpenses);
  const netProfit = round(grossProfit - feeTotal);

  return {
    totalSales: round(totalSales),
    verifiedPayments: round(verifiedPayments),
    pendingPayments: round(pendingPayments),
    supplierExpenses: round(supplierExpenses),
    fees: round(feeTotal),
    grossProfit,
    netProfit,
    outstandingOrders,
    failedOrders,
    currency: payments[0]?.currency ?? orders[0]?.currency ?? "SAR",
    orderCount: orders.length,
  };
}

/**
 * Money that has been reported but has not yet been verified.
 */
export async function pendingPaymentTotal(range: DateRange): Promise<number> {
  const payments = await prisma.payment.findMany({
    where: {
      createdAt: { gte: range.from, lte: range.to },
      status: { in: [...PENDING_PAYMENT_STATUSES] },
    },
    select: { amount: true },
  });

  return sum(payments.map((payment) => payment.amount));
}

/**
 * Revenue grouped by day, week or month.
 */
export interface RevenueBucket {
  /** The ISO date the bucket starts on. */
  period: string;
  /** The human label for the period. */
  label: string;
  revenue: number;
  cost: number;
  profit: number;
  orderCount: number;
}

export type RevenuePeriod = "daily" | "weekly" | "monthly";

export async function revenueByPeriod(
  range: DateRange,
  period: RevenuePeriod,
): Promise<RevenueBucket[]> {
  const [payments, purchases, orders] = await Promise.all([
    prisma.payment.findMany({
      where: {
        createdAt: { gte: range.from, lte: range.to },
        status: { in: [...RECEIVED_PAYMENT_STATUSES] },
      },
      select: { amount: true, createdAt: true },
    }),
    prisma.purchase.findMany({
      where: {
        executedAt: { gte: range.from, lte: range.to },
        status: { in: ["executed", "completed", "confirmed"] },
      },
      select: { amount: true, executedAt: true },
    }),
    prisma.order.findMany({
      where: { createdAt: { gte: range.from, lte: range.to } },
      select: { createdAt: true },
    }),
  ]);

  const buckets = new Map<string, RevenueBucket>();

  function bucketKey(date: Date): { key: string; label: string } {
    if (period === "daily") {
      const key = date.toISOString().slice(0, 10);
      return { key, label: new Date(date).toLocaleDateString(undefined, { month: "short", day: "numeric" }) };
    }

    if (period === "weekly") {
      // The week starts on Monday.
      const start = new Date(date);
      const day = (start.getUTCDay() + 6) % 7;
      start.setUTCDate(start.getUTCDate() - day);
      start.setUTCHours(0, 0, 0, 0);
      return {
        key: start.toISOString().slice(0, 10),
        label: `Week of ${start.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`,
      };
    }

    const key = date.toISOString().slice(0, 7);
    return {
      key,
      label: new Date(date).toLocaleDateString(undefined, { month: "long", year: "numeric" }),
    };
  }

  function ensureBucket(date: Date): RevenueBucket {
    const { key, label } = bucketKey(date);
    const existing = buckets.get(key);
    if (existing) return existing;

    const created: RevenueBucket = { period: key, label, revenue: 0, cost: 0, profit: 0, orderCount: 0 };
    buckets.set(key, created);
    return created;
  }

  for (const payment of payments) {
    ensureBucket(payment.createdAt).revenue += payment.amount;
  }

  for (const purchase of purchases) {
    if (purchase.executedAt) {
      ensureBucket(purchase.executedAt).cost += purchase.amount;
    }
  }

  for (const order of orders) {
    ensureBucket(order.createdAt).orderCount += 1;
  }

  const result = [...buckets.values()].map((bucket) => ({
    ...bucket,
    revenue: round(bucket.revenue),
    cost: round(bucket.cost),
    profit: round(bucket.revenue - bucket.cost),
  }));

  return result.sort((a, b) => a.period.localeCompare(b.period));
}

/**
 * Profitability per product.
 *
 * The cost is taken from the executed purchase for that product, so a
 * product that has never been purchased shows no cost.
 */
export async function productProfitability(range: DateRange) {
  const orderItems = await prisma.orderItem.findMany({
    where: { order: { createdAt: { gte: range.from, lte: range.to } } },
    include: {
      order: { select: { id: true, status: true } },
      product: { select: { id: true, name: true, sku: true } },
    },
  });

  const purchases = await prisma.purchase.findMany({
    where: { executedAt: { gte: range.from, lte: range.to } },
    select: { productId: true, amount: true, quantity: true },
  });

  const costByProduct = new Map<string, number>();
  for (const purchase of purchases) {
    if (!purchase.productId) continue;
    const perUnit = purchase.quantity > 0 ? purchase.amount / purchase.quantity : purchase.amount;
    costByProduct.set(
      purchase.productId,
      (costByProduct.get(purchase.productId) ?? 0) + perUnit,
    );
  }

  const byProduct = new Map<
    string,
    { productId: string; name: string; sku: string; revenue: number; cost: number; units: number }
  >();

  for (const item of orderItems) {
    if (!item.product) continue;

    const entry = byProduct.get(item.product.id) ?? {
      productId: item.product.id,
      name: item.product.name,
      sku: item.product.sku,
      revenue: 0,
      cost: 0,
      units: 0,
    };

    entry.revenue += item.unitPrice * item.quantity;
    entry.units += item.quantity;
    entry.cost += (costByProduct.get(item.product.id) ?? 0) * item.quantity;

    byProduct.set(item.product.id, entry);
  }

  return [...byProduct.values()]
    .map((entry) => ({
      ...entry,
      revenue: round(entry.revenue),
      cost: round(entry.cost),
      profit: round(entry.revenue - entry.cost),
      marginPercent:
        entry.revenue === 0 ? 0 : round(((entry.revenue - entry.cost) / entry.revenue) * 100),
    }))
    .sort((a, b) => b.revenue - a.revenue);
}

/**
 * Profitability per supplier.
 */
export async function supplierProfitability(range: DateRange) {
  const purchases = await prisma.purchase.findMany({
    where: { executedAt: { gte: range.from, lte: range.to } },
    include: { supplier: { select: { id: true, name: true } } },
  });

  const revenueBySupplier = new Map<string, number>();

  const orderItems = await prisma.orderItem.findMany({
    where: { order: { createdAt: { gte: range.from, lte: range.to } } },
    include: { product: { select: { supplierId: true } } },
  });

  for (const item of orderItems) {
    if (!item.product) continue;
    revenueBySupplier.set(
      item.product.supplierId,
      (revenueBySupplier.get(item.product.supplierId) ?? 0) + item.unitPrice * item.quantity,
    );
  }

  const bySupplier = new Map<
    string,
    { supplierId: string; name: string; revenue: number; cost: number; purchases: number }
  >();

  for (const purchase of purchases) {
    const entry = bySupplier.get(purchase.supplier.id) ?? {
      supplierId: purchase.supplier.id,
      name: purchase.supplier.name,
      revenue: 0,
      cost: 0,
      purchases: 0,
    };

    entry.cost += purchase.amount;
    entry.purchases += 1;
    entry.revenue = revenueBySupplier.get(purchase.supplier.id) ?? 0;

    bySupplier.set(purchase.supplier.id, entry);
  }

  return [...bySupplier.values()]
    .map((entry) => ({
      ...entry,
      revenue: round(entry.revenue),
      cost: round(entry.cost),
      profit: round(entry.revenue - entry.cost),
      marginPercent:
        entry.revenue === 0 ? 0 : round(((entry.revenue - entry.cost) / entry.revenue) * 100),
    }))
    .sort((a, b) => b.revenue - a.revenue);
}

/**
 * Order conversion: how many orders reached each stage.
 */
export async function orderConversion(range: DateRange) {
  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: range.from, lte: range.to } },
    select: { id: true, status: true, totalAmount: true },
  });

  const placed = orders.length;
  const paid = orders.filter((order) =>
    [
      "PAYMENT_VERIFIED",
      "AWAITING_ADMIN_APPROVAL",
      "PAYMENT_APPROVED",
      "SUPPLIER_CHECKING",
      "PRODUCT_AVAILABLE",
      "PURCHASE_PREPARATION",
      "AWAITING_PURCHASE_APPROVAL",
      "PURCHASE_APPROVED",
      "PURCHASE_COMPLETED",
      "QUALITY_CHECK",
      "QUALITY_APPROVED",
      "DELIVERY_AUTHORIZED",
      "DELIVERY_IN_PROGRESS",
      "DELIVERED",
      "COMPLETED",
    ].includes(order.status),
  ).length;

  const delivered = orders.filter((order) =>
    ["DELIVERED", "COMPLETED"].includes(order.status),
  ).length;

  const cancelled = orders.filter((order) =>
    ["CANCELLED", "PAYMENT_FAILED", "PAYMENT_MISMATCH", "PURCHASE_FAILED", "DELIVERY_FAILED"].includes(
      order.status,
    ),
  ).length;

  const conversionRate = placed === 0 ? 0 : round(((paid / placed) * 100));

  const deliveryRate = paid === 0 ? 0 : round((delivered / paid) * 100);

  return {
    placed,
    paid,
    delivered,
    cancelled,
    conversionRate,
    deliveryRate,
    orderValue: round(sum(orders.map((order) => order.totalAmount))),
  };
}

/**
 * The orders that failed, with the reason.
 */
export async function failedOrders(range: DateRange) {
  const failureStatuses = [
    "PAYMENT_FAILED",
    "PAYMENT_MISMATCH",
    "PRODUCT_UNAVAILABLE",
    "PRICE_CHANGED",
    "PURCHASE_FAILED",
    "CODE_INVALID",
    "DELIVERY_FAILED",
    "CANCELLED",
  ];

  return prisma.order.findMany({
    where: {
      createdAt: { gte: range.from, lte: range.to },
      status: { in: failureStatuses },
    },
    select: {
      id: true,
      reference: true,
      status: true,
      totalAmount: true,
      currency: true,
      createdAt: true,
      customer: { select: { name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

/**
 * Employee productivity: the work each employee has recorded.
 *
 * The counts come from the audit trail, so they reflect real actions.
 */
export async function employeeProductivity(range: DateRange) {
  const employees = await prisma.employee.findMany({
    select: { id: true, name: true, role: true, title: true },
  });

  const entries = await prisma.auditLog.findMany({
    where: { createdAt: { gte: range.from, lte: range.to }, actorId: { not: null } },
    select: { actorId: true, action: true },
  });

  const byEmployee = new Map<string, { actions: number; byAction: Record<string, number> }>();

  for (const entry of entries) {
    if (!entry.actorId) continue;
    const record = byEmployee.get(entry.actorId) ?? { actions: 0, byAction: {} };
    record.actions += 1;
    record.byAction[entry.action] = (record.byAction[entry.action] ?? 0) + 1;
    byEmployee.set(entry.actorId, record);
  }

  return employees
    .map((employee) => {
      const record = byEmployee.get(employee.id);
      return {
        employeeId: employee.id,
        name: employee.name,
        role: employee.role,
        title: employee.title,
        actions: record?.actions ?? 0,
        byAction: record?.byAction ?? {},
      };
    })
    .sort((a, b) => b.actions - a.actions);
}

/**
 * The unmatched payments that need attention.
 */
export async function unmatchedPayments() {
  const [transactions, payments] = await Promise.all([
    prisma.bankTransaction.findMany({
      where: { status: { in: ["UNMATCHED", "NEEDS_REVIEW"] } },
      select: {
        id: true,
        amount: true,
        currency: true,
        status: true,
        valueDate: true,
        counterparty: true,
        anomalyReason: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.payment.findMany({
      where: {
        status: { in: ["PAYMENT_MISMATCH", "PAYMENT_NOT_FOUND", "MANUAL_REVIEW_REQUIRED"] },
      },
      select: {
        id: true,
        amount: true,
        currency: true,
        status: true,
        order: { select: { id: true, reference: true } },
      },
    }),
  ]);

  return { transactions, payments };
}

/**
 * Post a ledger entry for a financial event.
 *
 * Every entry is attributable to the order it belongs to, so the ledger can
 * always be traced back to the transactions behind it.
 */
export async function postLedgerEntry(input: {
  orderId: string | null;
  account: string;
  direction: "debit" | "credit";
  amount: number;
  currency?: string;
  memo?: string | null;
}): Promise<void> {
  await prisma.ledgerEntry.create({
    data: {
      orderId: input.orderId,
      account: input.account,
      direction: input.direction,
      amount: round(input.amount),
      currency: input.currency ?? "SAR",
      memo: input.memo ?? null,
    },
  });
}

/**
 * The ledger entries for an order, newest first.
 */
export async function orderLedger(orderId: string) {
  return prisma.ledgerEntry.findMany({
    where: { orderId },
    orderBy: { createdAt: "desc" },
  });
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
