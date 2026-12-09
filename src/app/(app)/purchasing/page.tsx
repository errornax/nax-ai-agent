import { moneyString } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { getCopy } from "@/lib/i18n/copy";
import { PageHeader } from "@/components/layout/PageHeader";
import { requirePermission } from "@/modules/auth/guards";
import { listPurchaseRequests } from "@/lib/services/procurement-service";
import { PurchaseRequestTable } from "@/components/purchasing/PurchaseRequestTable";
import { PurchaseRequestForm } from "@/components/purchasing/PurchaseRequestForm";
import { isAlipayConfigured } from "@/lib/services/alipay-client";
import { latestSnapshots } from "@/lib/services/supplier-service";

export const dynamic = "force-dynamic";

/**
 * Purchasing.
 *
 * Every purchase request is visible here with its cost, its expected margin
 * and its approval state. A purchase is never executed without an
 * administrator's approval on record.
 */
export default async function PurchasingPage() {
  await requirePermission("purchases.view");
  const { t } = await getCopy();

  const [requests, supplier, candidateOrders, allProducts] = await Promise.all([
    listPurchaseRequests(),
    prisma.supplier.findFirst(),
    // Only orders whose payment has been approved are eligible for a
    // purchase request.
    prisma.order.findMany({
      where: { status: { in: ["PAYMENT_APPROVED", "SUPPLIER_CHECKING", "PRODUCT_AVAILABLE"] } },
      orderBy: { createdAt: "asc" },
      include: { customer: { select: { name: true } }, items: true },
    }),
    prisma.product.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      include: { supplier: { select: { id: true } } },
    }),
  ]);

  const alipayReady = isAlipayConfigured();

  // The latest recorded price for each supplier product. This is the
  // operator-confirmed price, not a live scrape.
  const snapshots = supplier ? await latestSnapshots(supplier.id) : [];
  const priceByExternalId = new Map(
    snapshots.map((snapshot) => [snapshot.externalProductId, snapshot.price]),
  );

  const products = allProducts
    .filter((product) => product.supplier.id === supplier?.id)
    .map((product) => ({
      productId: product.id,
      name: product.name,
      sku: product.sku,
      externalProductId: product.sku,
      latestPrice: moneyString(priceByExternalId.get(product.sku) ?? product.unitPrice),
      currency: product.currency,
    }));

  const orders = candidateOrders.map((order) => ({
    id: order.id,
    reference: order.reference,
    totalAmount: moneyString(order.totalAmount),
    currency: order.currency,
    customerName: order.customer.name,
    items: order.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      name: item.name,
      quantity: item.quantity,
      unitPrice: moneyString(item.unitPrice),
    })),
  }));

  return (
    <div>
      <PageHeader
        title={t("page.purchasing.title")}
        description={t("page.purchasing.subtitle")}
        breadcrumbs={[{ label: t("nav.purchasing") }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {requests.length} request{requests.length === 1 ? "" : "s"}
          </span>
        }
      />

      <div className="space-y-4">
        {!alipayReady && (
          <section className="nx-panel border-[var(--nx-warning-border)] p-4">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-warning)]">
              Alipay is not connected
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--nx-text-muted)]">
              The Alipay Global merchant API requires merchant onboarding, a signing key and a
              signed commercial agreement. Until those exist, purchases use the human-assisted
              checkout and the administrator records the supplier&apos;s reference afterwards.
            </p>
          </section>
        )}

        {supplier && products.length > 0 && orders.length > 0 && (
          <PurchaseRequestForm
            orders={orders}
            products={products}
            supplierId={supplier.id}
          />
        )}

        <PurchaseRequestTable requests={requests} />
      </div>
    </div>
  );
}
