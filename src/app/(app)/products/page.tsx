import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/modules/auth/guards";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProductTable } from "@/components/products/ProductTable";

export const dynamic = "force-dynamic";

/**
 * The product catalogue.
 *
 * This is the internal view: the supplier's cost, the selling price and the
 * stock state, all of which are hidden from the storefront. The list comes
 * from the `Product` table, which mirrors the supplier's catalogue.
 */
export default async function ProductsPage() {
  await requirePermission("products.view");

  const [products, storefronts] = await Promise.all([
    prisma.product.findMany({
      orderBy: [{ category: "asc" }, { name: "asc" }],
      include: {
        supplier: { select: { name: true } },
        storefront: { select: { id: true, sellingPrice: true, inStock: true, active: true } },
      },
    }),
    prisma.supplier.findMany({ select: { id: true, name: true } }),
  ]);

  const rows = products.map((product) => {
    const listing = product.storefront[0] ?? null;

    return {
      id: product.id,
      name: product.name,
      sku: product.sku,
      category: product.category,
      supplier: product.supplier.name,
      unitPrice: product.unitPrice,
      sellingPrice: listing?.sellingPrice ?? null,
      currency: product.currency,
      stockStatus: listing ? (listing.inStock ? "in_stock" : "out_of_stock") : "not_listed",
      listed: listing?.active ?? false,
    };
  });

  return (
    <div>
      <PageHeader
        title="Products"
        description="The supplier catalogue and what is listed on the storefront."
        breadcrumbs={[{ label: "Products" }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {products.length} products
          </span>
        }
      />

      {products.length === 0 ? (
        <section className="nx-panel">
          <EmptyState
            title="The catalogue is empty"
            description="Products are added when the supplier research records them."
          />
        </section>
      ) : (
        <ProductTable products={rows} />
      )}
    </div>
  );
}
