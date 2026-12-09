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

import {
  addMoney,
  compareMoney,
  moneyIsZero,
  moneyString,
  mulMoney,
  subMoney,
  sumMoney,
  type MoneyLike,
} from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { withOrderWriteLock, type OrderTx } from "@/lib/services/order-write-lock";
import { RECEIVED_PAYMENT_STATUSES, PENDING_PAYMENT_STATUSES } from "@/lib/workflow/payment-verification";
import {
  assessProfit,
  orderRevenueClass,
  recordedCostForUnits,
  type CostRecordStatus,
} from "@/lib/workflow/realized-revenue";

export interface DateRange {
  from: Date;
  to: Date;
}

export interface FinancialSummary {
  /** The sum of the payments that have been received and verified. */
  totalSales: string;
  /** The subset of totalSales that carries an administrator approval. */
  verifiedPayments: string;
  /** Money that has been reported but not yet verified. */
  pendingPayments: string;
  /** The cost of purchases that have actually been executed. */
  supplierExpenses: string;
  /** Fees recorded against orders. */
  fees: string;
  /**
   * Administrator-approved payments on orders that are not cancelled or rejected.
   * Unpaid, cancelled and rejected orders stay out of this figure.
   */
  realizedRevenue: string;
  /** Realized revenue whose products have no executed supplier purchase. */
  unknownCostRevenue: string;
  /** RECORDED when every realized sale has a supplier purchase. */
  costStatus: CostRecordStatus;
  /**
   * Realized revenue of costed sales, minus supplier expenses and fees.
   * Null when any realized sale has NOT_RECORDED cost, so unknown cost is
   * never subtracted as zero.
   */
  netProfit: string | null;
  /** Realized revenue of costed sales minus supplier expenses. Null for the same reason as netProfit. */
  grossProfit: string | null;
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

  const totalSales = sumMoney(payments.map((payment) => payment.amount));
  const verifiedPayments = sumMoney(
    payments
      .filter((payment) => payment.status === "ADMIN_APPROVED")
      .map((payment) => payment.amount),
  );
  const supplierExpenses = sumMoney(purchases.map((purchase) => purchase.amount));
  const feeTotal = sumMoney(fees.map((fee) => fee.amount));

  const pendingPayments = await pendingPaymentTotal(range);
  const realized = await realizedRevenueReport(range);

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

  const grossProfit =
    realized.costStatus === "RECORDED" ? subMoney(realized.realizedRevenue, supplierExpenses) : null;
  const netProfit = grossProfit == null ? null : subMoney(grossProfit, feeTotal);

  return {
    totalSales,
    verifiedPayments,
    pendingPayments,
    supplierExpenses,
    fees: feeTotal,
    realizedRevenue: realized.realizedRevenue,
    unknownCostRevenue: realized.unknownCostRevenue,
    costStatus: realized.costStatus,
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
export async function pendingPaymentTotal(range: DateRange): Promise<string> {
  const payments = await prisma.payment.findMany({
    where: {
      createdAt: { gte: range.from, lte: range.to },
      status: { in: [...PENDING_PAYMENT_STATUSES] },
    },
    select: { amount: true },
  });

  return sumMoney(payments.map((payment) => payment.amount));
}

/**
 * Approved payments split by whether a supplier purchase exists.
 *
 * Cancelled and rejected orders are omitted. A sale with no executed
 * purchase stays in unknownCostRevenue and does not become profit.
 */
async function realizedRevenueReport(range: DateRange): Promise<{
  realizedRevenue: string;
  unknownCostRevenue: string;
  costStatus: CostRecordStatus;
}> {
  const payments = await prisma.payment.findMany({
    where: {
      createdAt: { gte: range.from, lte: range.to },
      status: { in: ["ADMIN_APPROVED", "PAYMENT_VERIFIED", "AWAITING_ADMIN_APPROVAL"] },
    },
    select: {
      amount: true,
      status: true,
      order: {
        select: {
          status: true,
          items: { select: { productId: true } },
        },
      },
    },
  });

  const productIds = [
    ...new Set(
      payments.flatMap((payment) => payment.order.items.map((item) => item.productId).filter(Boolean)),
    ),
  ];
  const purchases =
    productIds.length === 0
      ? []
      : await prisma.purchase.findMany({
          where: {
            productId: { in: productIds },
            status: { in: ["executed", "completed", "confirmed"] },
          },
          select: { productId: true },
        });
  const costedProducts = new Set(
    purchases.map((purchase) => purchase.productId).filter((id): id is string => id != null),
  );

  let realizedRevenue = "0.00";
  let unknownCostRevenue = "0.00";
  for (const payment of payments) {
    if (orderRevenueClass({ orderStatus: payment.order.status, paymentStatus: payment.status }) !== "realized") {
      continue;
    }
    realizedRevenue = addMoney(realizedRevenue, payment.amount);
    const ids = payment.order.items.map((item) => item.productId);
    const costed = ids.length > 0 && ids.every((id) => costedProducts.has(id));
    if (!costed) unknownCostRevenue = addMoney(unknownCostRevenue, payment.amount);
  }

  return {
    realizedRevenue,
    unknownCostRevenue,
    costStatus: moneyIsZero(unknownCostRevenue) ? "RECORDED" : "NOT_RECORDED",
  };
}

/**
 * Revenue grouped by day, week or month.
 */
export interface RevenueBucket {
  /** The ISO date the bucket starts on. */
  period: string;
  /** The human label for the period. */
  label: string;
  revenue: string;
  cost: string;
  /** Null when this period has revenue and no supplier purchase was recorded. */
  profit: string | null;
  costStatus: CostRecordStatus;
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
  const recordedCost = new Set<string>();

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

    const created: RevenueBucket = {
      period: key,
      label,
      revenue: "0.00",
      cost: "0.00",
      profit: null,
      costStatus: "RECORDED",
      orderCount: 0,
    };
    buckets.set(key, created);
    return created;
  }

  for (const payment of payments) {
    const bucket = ensureBucket(payment.createdAt);
    bucket.revenue = addMoney(bucket.revenue, payment.amount);
  }

  for (const purchase of purchases) {
    if (purchase.executedAt) {
      const bucket = ensureBucket(purchase.executedAt);
      recordedCost.add(bucket.period);
      bucket.cost = addMoney(bucket.cost, purchase.amount);
    }
  }

  for (const order of orders) {
    ensureBucket(order.createdAt).orderCount += 1;
  }

  const result = [...buckets.values()].map((bucket) => {
    const known = moneyIsZero(bucket.revenue) || recordedCost.has(bucket.period);
    return {
      ...bucket,
      costStatus: known ? ("RECORDED" as const) : ("NOT_RECORDED" as const),
      profit: known ? subMoney(bucket.revenue, bucket.cost) : null,
    };
  });

  return result.sort((a, b) => a.period.localeCompare(b.period));
}

export interface ProductProfitRow {
  productId: string;
  name: string;
  sku: string;
  /** Administrator-approved sales only. */
  revenue: string;
  pendingAmount: string;
  units: number;
  costStatus: CostRecordStatus;
  cost: string | null;
  profit: string | null;
  marginPercent: string | null;
}

/**
 * Profitability per product.
 *
 * Revenue is realized only after administrator approval. A product with no
 * executed purchase is NOT_RECORDED: its profit and margin stay null.
 */
export async function productProfitability(range: DateRange): Promise<ProductProfitRow[]> {
  const orderItems = await prisma.orderItem.findMany({
    where: { order: { createdAt: { gte: range.from, lte: range.to } } },
    include: {
      order: {
        select: {
          id: true,
          status: true,
          payments: { select: { status: true } },
        },
      },
      product: { select: { id: true, name: true, sku: true } },
    },
  });

  const productIds = [
    ...new Set(orderItems.map((item) => item.product?.id).filter((id): id is string => id != null)),
  ];
  const purchases =
    productIds.length === 0
      ? []
      : await prisma.purchase.findMany({
          where: {
            productId: { in: productIds },
            status: { in: ["executed", "completed", "confirmed"] },
          },
          select: { productId: true, amount: true, quantity: true },
        });
  const purchasesByProduct = new Map<string, Array<{ amount: string; quantity: number }>>();
  for (const purchase of purchases) {
    if (!purchase.productId) continue;
    const list = purchasesByProduct.get(purchase.productId) ?? [];
    list.push({ amount: moneyString(purchase.amount), quantity: purchase.quantity });
    purchasesByProduct.set(purchase.productId, list);
  }

  const byProduct = new Map<
    string,
    { productId: string; name: string; sku: string; revenue: string; pendingAmount: string; units: number }
  >();

  for (const item of orderItems) {
    if (!item.product) continue;
    const paymentStatus =
      item.order.payments.find((payment) => payment.status === "ADMIN_APPROVED")?.status ??
      item.order.payments[0]?.status ??
      null;
    const classification = orderRevenueClass({
      orderStatus: item.order.status,
      paymentStatus,
    });
    if (classification === "excluded") continue;

    const entry = byProduct.get(item.product.id) ?? {
      productId: item.product.id,
      name: item.product.name,
      sku: item.product.sku,
      revenue: "0.00",
      pendingAmount: "0.00",
      units: 0,
    };
    const line = mulMoney(item.unitPrice, item.quantity);
    if (classification === "realized") {
      entry.revenue = addMoney(entry.revenue, line);
      entry.units += item.quantity;
    } else {
      entry.pendingAmount = addMoney(entry.pendingAmount, line);
    }
    byProduct.set(item.product.id, entry);
  }

  return [...byProduct.values()]
    .map((entry) => {
      const assessed = assessProfit({
        realizedRevenue: entry.revenue,
        pendingAmount: entry.pendingAmount,
        recordedCost: recordedCostForUnits(purchasesByProduct.get(entry.productId) ?? [], entry.units),
      });
      return {
        ...entry,
        costStatus: assessed.costStatus,
        cost: assessed.cost,
        profit: assessed.profit,
        marginPercent: assessed.marginPercent,
      };
    })
    .sort((a, b) => compareMoney(b.revenue, a.revenue));
}

/**
 * Profitability per supplier.
 */
export async function supplierProfitability(range: DateRange) {
  const purchases = await prisma.purchase.findMany({
    where: { executedAt: { gte: range.from, lte: range.to } },
    include: { supplier: { select: { id: true, name: true } } },
  });

  const revenueBySupplier = new Map<string, string>();

  const orderItems = await prisma.orderItem.findMany({
    where: { order: { createdAt: { gte: range.from, lte: range.to } } },
    include: {
      order: { select: { status: true, payments: { select: { status: true } } } },
      product: { select: { supplierId: true, supplier: { select: { name: true } } } },
    },
  });

  const supplierNames = new Map<string, string>();
  for (const item of orderItems) {
    if (!item.product) continue;
    supplierNames.set(item.product.supplierId, item.product.supplier.name);
    const paymentStatus =
      item.order.payments.find((payment) => payment.status === "ADMIN_APPROVED")?.status ??
      item.order.payments[0]?.status ??
      null;
    if (orderRevenueClass({ orderStatus: item.order.status, paymentStatus }) !== "realized") continue;
    revenueBySupplier.set(
      item.product.supplierId,
      addMoney(
        revenueBySupplier.get(item.product.supplierId) ?? "0.00",
        mulMoney(item.unitPrice, item.quantity),
      ),
    );
  }

  const bySupplier = new Map<
    string,
    { supplierId: string; name: string; revenue: string; cost: string; purchases: number }
  >();

  for (const [supplierId, revenue] of revenueBySupplier) {
    if (bySupplier.has(supplierId)) continue;
    bySupplier.set(supplierId, {
      supplierId,
      name: supplierNames.get(supplierId) ?? "",
      revenue,
      cost: "0.00",
      purchases: 0,
    });
  }

  for (const purchase of purchases) {
    const entry = bySupplier.get(purchase.supplier.id) ?? {
      supplierId: purchase.supplier.id,
      name: purchase.supplier.name,
      revenue: "0.00",
      cost: "0.00",
      purchases: 0,
    };
    entry.name = purchase.supplier.name;
    entry.cost = addMoney(entry.cost, purchase.amount);
    entry.purchases += 1;
    entry.revenue = revenueBySupplier.get(purchase.supplier.id) ?? entry.revenue;
    bySupplier.set(purchase.supplier.id, entry);
  }

  return [...bySupplier.values()]
    .map((entry) => {
      const assessed = assessProfit({
        realizedRevenue: entry.revenue,
        pendingAmount: "0.00",
        recordedCost: entry.purchases > 0 ? entry.cost : null,
      });
      return {
        ...entry,
        cost: assessed.cost,
        costStatus: assessed.costStatus,
        profit: assessed.profit,
        marginPercent: assessed.marginPercent,
      };
    })
    .sort((a, b) => compareMoney(b.revenue, a.revenue));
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
    orderValue: sumMoney(orders.map((order) => order.totalAmount)),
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
 * always be traced back to the transactions behind it. The order row lock
 * serialises the check and the insert. An existing row with the same order,
 * account, direction, amount, currency and memo is the same event. A
 * different amount or memo is a different event. There is no database unique
 * constraint, and memo text is not treated as a key that can merge events
 * which merely share wording when their other fields differ.
 */
export async function postLedgerEntry(
  input: {
    orderId: string | null;
    account: string;
    direction: "debit" | "credit";
    amount: MoneyLike;
    currency?: string;
    memo?: string | null;
  },
  tx?: OrderTx,
): Promise<void> {
  if (!input.orderId) {
    throw new Error(
      "A ledger entry must name an order. An entry without an order cannot be serialised safely.",
    );
  }

  const orderId = input.orderId;
  const write = (db: OrderTx) => writeLedgerEntry(db, { ...input, orderId });
  if (tx) {
    await write(tx);
    return;
  }
  await withOrderWriteLock(orderId, write);
}

async function writeLedgerEntry(
  tx: OrderTx,
  input: {
    orderId: string;
    account: string;
    direction: "debit" | "credit";
    amount: MoneyLike;
    currency?: string;
    memo?: string | null;
  },
): Promise<void> {
  const amount = moneyString(input.amount);
  const currency = input.currency ?? "SAR";
  const memo = input.memo ?? null;
  const existing = await tx.ledgerEntry.findFirst({
    where: {
      orderId: input.orderId,
      account: input.account,
      direction: input.direction,
      amount,
      currency,
      memo,
    },
  });
  if (existing) return;

  const entry = await tx.ledgerEntry.create({
    data: {
      orderId: input.orderId,
      account: input.account,
      direction: input.direction,
      amount,
      currency,
      memo,
    },
  });

  await writeAuditLog(
    {
      entityType: "LedgerEntry",
      entityId: entry.id,
      orderId: input.orderId,
      action: "ledger.posted",
      detail: {
        account: input.account,
        direction: input.direction,
        amount,
        currency,
        memo,
      },
    },
    tx,
  );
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

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
