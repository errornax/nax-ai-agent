/**
 * Supplier catalogue monitoring.
 *
 * The supplier storefront at https://wzyp.cn/shop/jistai is protected by an
 * Alibaba ESA WAF with a slide CAPTCHA. It offers no documented API, and the
 * CAPTCHA must not be bypassed (rule 12).
 *
 * So the catalogue is captured by a human operator through the assisted
 * workflow below, and every capture is recorded as a `SupplierSnapshot` with
 * its evidence and timestamp. Nothing here invents a product, a price or a
 * stock state — a snapshot only ever records what an operator actually saw.
 *
 * The monitoring module answers three questions about a product:
 *   - What is the latest known price?
 *   - Has the price moved since the customer checked out?
 *   - If it moved, what happens to the margin?
 */

import {
  changePercent as percentMovement,
  compareMoney,
  moneyString,
  priceMovedMaterially,
  subMoney,
} from "@/lib/money";
import type { MoneyLike } from "@/lib/money";
import { prisma, type Prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";

export const STOCK_STATUSES = ["in_stock", "out_of_stock", "unlimited", "unknown"] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

/** How a snapshot was obtained. */
export const SNAPSHOT_SOURCES = ["manual_assisted", "official_api"] as const;
export type SnapshotSource = (typeof SNAPSHOT_SOURCES)[number];

/**
 * A price movement that exceeds this fraction of the price triggers a
 * purchase pause. Below it, the change is recorded but the purchase may
 * continue.
 */
export const PRICE_CHANGE_THRESHOLD = 0.001; // 0.1%

export class SupplierError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SupplierError";
  }
}

export interface RecordSnapshotInput {
  supplierId: string;
  externalProductId: string;
  productName: string;
  price: number;
  currency?: string;
  stockStatus?: StockStatus;
  minQuantity?: number | null;
  maxQuantity?: number | null;
  source?: SnapshotSource;
  evidence?: Record<string, unknown>;
  checkedById?: string | null;
}

/**
 * Record what the operator saw on the supplier storefront.
 *
 * This never fabricates: the values are exactly what the operator entered,
 * and the evidence carries the URL they looked at.
 */
export async function recordSnapshot(input: RecordSnapshotInput) {
  if (!input.externalProductId.trim()) {
    throw new SupplierError("The supplier's product identifier is required.");
  }

  if (!Number.isFinite(input.price) || input.price < 0) {
    throw new SupplierError("A valid price is required.");
  }

  const snapshot = await prisma.supplierSnapshot.create({
    data: {
      supplierId: input.supplierId,
      externalProductId: input.externalProductId.trim(),
      productName: input.productName.trim(),
      price: input.price,
      currency: input.currency ?? "SAR",
      stockStatus: input.stockStatus ?? "unknown",
      minQuantity: input.minQuantity ?? null,
      maxQuantity: input.maxQuantity ?? null,
      source: input.source ?? "manual_assisted",
      evidence: JSON.stringify(input.evidence ?? {}),
      checkedById: input.checkedById ?? null,
    },
  });

  await writeAuditLog({
    entityType: "SupplierSnapshot",
    entityId: snapshot.id,
    action: "supplier.snapshot_recorded",
    actorId: input.checkedById ?? null,
    detail: {
      supplierId: input.supplierId,
      externalProductId: snapshot.externalProductId,
      price: snapshot.price,
      currency: snapshot.currency,
      stockStatus: snapshot.stockStatus,
      source: snapshot.source,
    },
  });

  logger.info("Supplier snapshot recorded", {
    supplierId: input.supplierId,
    externalProductId: snapshot.externalProductId,
    price: snapshot.price,
  });

  return snapshot;
}

/**
 * The latest snapshot for each supplier product.
 */
export async function latestSnapshots(supplierId: string) {
  const snapshots = await prisma.supplierSnapshot.findMany({
    where: { supplierId },
    orderBy: { checkedAt: "desc" },
  });

  const latest = new Map<string, (typeof snapshots)[number]>();

  for (const snapshot of snapshots) {
    if (!latest.has(snapshot.externalProductId)) {
      latest.set(snapshot.externalProductId, snapshot);
    }
  }

  return [...latest.values()];
}

/**
 * The price history for one supplier product.
 */
export async function priceHistory(
  supplierId: string,
  externalProductId: string,
): Promise<
  Array<{
    id: string;
    price: string;
    currency: string;
    stockStatus: string;
    checkedAt: Date;
    checkedBy: string | null;
  }>
> {
  const snapshots = await prisma.supplierSnapshot.findMany({
    where: { supplierId, externalProductId },
    orderBy: { checkedAt: "desc" },
    include: { checker: { select: { name: true } } },
  });

  return snapshots.map((snapshot) => ({
    id: snapshot.id,
    price: moneyString(snapshot.price),
    currency: snapshot.currency,
    stockStatus: snapshot.stockStatus,
    checkedAt: snapshot.checkedAt,
    checkedBy: snapshot.checker?.name ?? null,
  }));
}

/**
 * The result of comparing the agreed price against the current price.
 */
export interface PriceComparison {
  changed: boolean;
  previousPrice: string;
  currentPrice: string;
  changePercent: string;
  /** The margin at the agreed price. */
  previousMargin: string;
  /** The margin at the current price. */
  currentMargin: string;
  /** The margin difference — negative when the margin has shrunk. */
  marginDelta: string;
  /** Whether the change is large enough to require a review. */
  requiresReview: boolean;
}

/**
 * Compare the price agreed with the customer against the current price.
 *
 * A price increase reduces the margin. When the change is material the
 * purchase must be paused and referred to the administrator — the system
 * never silently purchases at a different price.
 */
export function comparePrice(
  previousPrice: MoneyLike,
  currentPrice: MoneyLike,
  revenueAmount: MoneyLike,
): PriceComparison {
  const movement = percentMovement(previousPrice, currentPrice);

  // The threshold is a fraction of the price, so a small absolute change on
  // a cheap product is not treated as a material price movement.
  const changed = priceMovedMaterially(previousPrice, currentPrice);

  const previousMargin = subMoney(revenueAmount, previousPrice);
  const currentMargin = subMoney(revenueAmount, currentPrice);

  return {
    changed,
    previousPrice: moneyString(previousPrice),
    currentPrice: moneyString(currentPrice),
    changePercent: movement,
    previousMargin,
    currentMargin,
    marginDelta: subMoney(currentMargin, previousMargin),
    // Only a price increase needs a decision: a lower price does not put the
    // company at risk, though it is still recorded.
    requiresReview: changed && compareMoney(currentPrice, previousPrice) > 0,
  };
}

/**
 * Record a price change against an order and pause its purchase.
 *
 * The purchase is not cancelled — it is held for review, with the new margin
 * attached so the administrator can decide.
 */
type SupplierDb = Prisma.TransactionClient | typeof prisma;

export async function recordPriceChange(
  input: {
    supplierId: string;
    externalProductId: string;
    productId?: string | null;
    orderId?: string | null;
    previousPrice: MoneyLike;
    newPrice: MoneyLike;
    revenueAmount: MoneyLike;
    currency?: string;
    actorId?: string | null;
  },
  db: SupplierDb = prisma,
) {
  const comparison = comparePrice(input.previousPrice, input.newPrice, input.revenueAmount);

  const change = await db.priceChange.create({
    data: {
      supplierId: input.supplierId,
      externalProductId: input.externalProductId,
      productId: input.productId ?? null,
      orderId: input.orderId ?? null,
      previousPrice: moneyString(input.previousPrice),
      newPrice: moneyString(input.newPrice),
      currency: input.currency ?? "SAR",
      changePercent: comparison.changePercent,
      action: comparison.requiresReview ? "purchase_paused" : "recorded",
      impact: JSON.stringify({
        previousMargin: comparison.previousMargin,
        currentMargin: comparison.currentMargin,
        marginDelta: comparison.marginDelta,
        requiresReview: comparison.requiresReview,
      }),
      reviewStatus: comparison.requiresReview ? "pending" : "not_required",
    },
  });

  await writeAuditLog({
    entityType: "PriceChange",
    entityId: change.id,
    orderId: input.orderId ?? null,
    action: comparison.requiresReview ? "supplier.price_changed_review_required" : "supplier.price_changed",
    actorId: input.actorId ?? null,
    detail: {
      externalProductId: input.externalProductId,
      previousPrice: moneyString(input.previousPrice),
      newPrice: moneyString(input.newPrice),
      changePercent: comparison.changePercent,
      marginDelta: comparison.marginDelta,
      requiresReview: comparison.requiresReview,
    },
  },
  db,
  );

  return { change, comparison };
}

/**
 * The price changes awaiting administrator review.
 */
export async function pendingPriceReviews() {
  return prisma.priceChange.findMany({
    where: { reviewStatus: "pending" },
    include: {
      order: { select: { id: true, reference: true, status: true } },
      supplier: { select: { name: true } },
    },
    orderBy: { createdAt: "asc" },
  });
}
