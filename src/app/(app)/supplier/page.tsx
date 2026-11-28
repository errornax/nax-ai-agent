import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/modules/auth/guards";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { SnapshotForm } from "@/components/supplier/SnapshotForm";
import { PriceHistoryTable } from "@/components/supplier/PriceHistoryTable";
import { PriceReviewPanel } from "@/components/supplier/PriceReviewPanel";
import { pendingPriceReviews } from "@/lib/services/supplier-service";

export const dynamic = "force-dynamic";

/**
 * Supplier research.
 *
 * The supplier storefront at https://wzyp.cn/shop/jistai sits behind a
 * CAPTCHA-protected WAF and offers no public API, so the catalogue is
 * captured by a human operator and recorded here with its evidence. Every
 * snapshot carries the price and stock the operator actually saw.
 */
export default async function SupplierPage() {
  await requirePermission("supplier.view");

  const [supplier, snapshots, priceChanges, reviews] = await Promise.all([
    prisma.supplier.findFirst(),
    prisma.supplierSnapshot.findMany({
      orderBy: { checkedAt: "desc" },
      take: 100,
      include: { checker: { select: { name: true } } },
    }),
    prisma.priceChange.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        order: { select: { id: true, reference: true } },
        supplier: { select: { name: true } },
      },
    }),
    pendingPriceReviews(),
  ]);

  const snapshotRows = snapshots.map((snapshot) => ({
    id: snapshot.id,
    externalProductId: snapshot.externalProductId,
    productName: snapshot.productName,
    price: snapshot.price,
    currency: snapshot.currency,
    stockStatus: snapshot.stockStatus,
    source: snapshot.source,
    checkedAt: snapshot.checkedAt.toISOString(),
    checkedBy: snapshot.checker?.name ?? "—",
  }));

  const changeRows = priceChanges.map((change) => ({
    id: change.id,
    externalProductId: change.externalProductId,
    previousPrice: change.previousPrice,
    newPrice: change.newPrice,
    changePercent: change.changePercent,
    currency: change.currency,
    action: change.action,
    reviewStatus: change.reviewStatus,
    orderReference: change.order?.reference ?? null,
    supplier: change.supplier.name,
    createdAt: change.createdAt.toISOString(),
  }));

  const reviewRows = reviews.map((review) => ({
    id: review.id,
    externalProductId: review.externalProductId,
    previousPrice: review.previousPrice,
    newPrice: review.newPrice,
    changePercent: review.changePercent,
    currency: review.currency,
    orderId: review.orderId,
    orderReference: review.order?.reference ?? null,
    impact: review.impact,
  }));

  return (
    <div>
      <PageHeader
        title="Supplier Research"
        description="The supplier catalogue, the price history and the price changes waiting for review."
        breadcrumbs={[{ label: "Supplier" }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {supplier?.name ?? "No supplier"}
          </span>
        }
      />

      <div className="space-y-4">
        {/* The storefront's access restrictions, stated plainly. */}
        <section className="nx-panel border-[var(--nx-warning-border)] p-4">
          <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-warning)]">
            The supplier storefront is not automated
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--nx-text-muted)]">
            {supplier?.baseUrl ?? "The supplier"} is protected by an Alibaba ESA web application
            firewall with a slide CAPTCHA, and it publishes no API. The CAPTCHA is not bypassed and
            no access restriction is circumvented. Instead, an operator opens the storefront,
            records what is shown, and the capture is stored below with its timestamp and evidence.
          </p>
        </section>

        {reviewRows.length > 0 && <PriceReviewPanel reviews={reviewRows} />}

        <SnapshotForm supplierId={supplier?.id ?? "default-supplier"} />

        <PriceHistoryTable snapshots={snapshotRows} />

        {changeRows.length > 0 && (
          <section className="nx-panel overflow-hidden">
            <div className="border-b border-[var(--nx-border)] px-4 py-3">
              <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
                Price changes
              </h2>
              <p className="mt-0.5 text-[0.6875rem] text-[var(--nx-text-subtle)]">
                A price increase pauses the purchase until the administrator has reviewed the new
                margin.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[0.8125rem]">
                <thead>
                  <tr className="border-b border-[var(--nx-border)] text-xs text-[var(--nx-text-muted)]">
                    <th className="px-4 py-2.5 text-start font-medium">Product</th>
                    <th className="px-4 py-2.5 text-start font-medium">Order</th>
                    <th className="px-4 py-2.5 text-end font-medium">Was</th>
                    <th className="px-4 py-2.5 text-end font-medium">Now</th>
                    <th className="px-4 py-2.5 text-end font-medium">Change</th>
                    <th className="px-4 py-2.5 text-start font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nx-border-subtle)]">
                  {changeRows.map((change) => (
                    <tr key={change.id}>
                      <td className="px-4 py-2.5">
                        <span className="font-mono text-[0.75rem] text-[var(--nx-text-secondary)]">
                          {change.externalProductId}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[0.75rem] text-[var(--nx-text-muted)]">
                        {change.orderReference ?? "—"}
                      </td>
                      <td className="px-4 py-2.5 text-end tabular-nums text-[var(--nx-text-muted)]">
                        {change.previousPrice.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-end tabular-nums text-[var(--nx-text)]">
                        {change.newPrice.toFixed(2)} {change.currency}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-end tabular-nums ${
                          change.changePercent > 0
                            ? "text-[var(--nx-error)]"
                            : "text-[var(--nx-success)]"
                        }`}
                      >
                        {change.changePercent.toFixed(1)}%
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge
                          tone={
                            change.reviewStatus === "pending"
                              ? "warning"
                              : change.reviewStatus === "reviewed"
                                ? "success"
                                : "neutral"
                          }
                          dot
                        >
                          {change.action.replace(/_/g, " ")}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {snapshots.length === 0 && (
          <section className="nx-panel">
            <EmptyState
              title="No supplier snapshots yet"
              description="Record the first capture above to start the price history."
            />
          </section>
        )}
      </div>
    </div>
  );
}
