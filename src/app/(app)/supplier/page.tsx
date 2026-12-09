import { isPositiveDecimal, moneyString, percentString } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { formatMoney, formatPercent } from "@/lib/i18n/format";
import { getCopy } from "@/lib/i18n/copy";
import { recordStatusLabel } from "@/lib/i18n/labels";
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
  const { locale, t } = await getCopy();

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
    previousPrice: moneyString(review.previousPrice),
    newPrice: moneyString(review.newPrice),
    changePercent: percentString(review.changePercent),
    currency: review.currency,
    orderId: review.orderId,
    orderReference: review.order?.reference ?? null,
    impact: review.impact,
  }));

  return (
    <div>
      <PageHeader
        title={t("page.supplier.title")}
        description={t("page.supplier.subtitle")}
        breadcrumbs={[{ label: t("nav.supplier") }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {supplier?.name ?? t("supplier.none")}
          </span>
        }
      />

      <div className="space-y-4">
        {/* The storefront's access restrictions, stated plainly. */}
        <section className="nx-panel border-[var(--nx-warning-border)] p-4">
          <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-warning)]">
            {t("supplier.notAutomated")}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--nx-text-muted)]">
            {t("supplier.waf", {
              url: `\u2066${supplier?.baseUrl ?? t("supplier.theSupplier")}\u2069`,
            })}
          </p>
        </section>

        {reviewRows.length > 0 && <PriceReviewPanel reviews={reviewRows} />}

        <SnapshotForm supplierId={supplier?.id ?? "default-supplier"} />

        <PriceHistoryTable snapshots={snapshotRows} />

        {changeRows.length > 0 && (
          <section className="nx-panel overflow-hidden">
            <div className="border-b border-[var(--nx-border)] px-4 py-3">
              <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
                {t("supplier.review")}
              </h2>
              <p className="mt-0.5 text-[0.6875rem] text-[var(--nx-text-subtle)]">
                {t("supplier.reviewHint")}
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[0.8125rem]">
                <thead>
                  <tr className="border-b border-[var(--nx-border)] text-xs text-[var(--nx-text-muted)]">
                    <th className="px-4 py-2.5 text-start font-medium">{t("common.product")}</th>
                    <th className="px-4 py-2.5 text-start font-medium">{t("common.order")}</th>
                    <th className="px-4 py-2.5 text-end font-medium">{t("common.was")}</th>
                    <th className="px-4 py-2.5 text-end font-medium">{t("common.now")}</th>
                    <th className="px-4 py-2.5 text-end font-medium">{t("common.change")}</th>
                    <th className="px-4 py-2.5 text-start font-medium">{t("common.action")}</th>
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
                        {formatMoney(locale, change.previousPrice, change.currency)}
                      </td>
                      <td className="px-4 py-2.5 text-end tabular-nums text-[var(--nx-text)]">
                        {formatMoney(locale, change.newPrice, change.currency)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-end tabular-nums ${
                          isPositiveDecimal(change.changePercent)
                            ? "text-[var(--nx-error)]"
                            : "text-[var(--nx-success)]"
                        }`}
                      >
                        {formatPercent(locale, change.changePercent)}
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
                          {recordStatusLabel(locale, change.action)}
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
              title={t("supplier.noneTitle")}
              description={t("empty.supplierHistory")}
            />
          </section>
        )}
      </div>
    </div>
  );
}
