import { StatusBadge } from "@/components/ui/StatusBadge";

interface ProductRow {
  id: string;
  name: string;
  sku: string;
  category: string | null;
  supplier: string;
  unitPrice: number;
  sellingPrice: number | null;
  currency: string;
  stockStatus: string;
  listed: boolean;
}

/**
 * The product catalogue table.
 */
export function ProductTable({ products }: { products: ProductRow[] }) {
  return (
    <section className="nx-panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-[0.8125rem]">
          <thead>
            <tr className="border-b border-[var(--nx-border)] text-xs text-[var(--nx-text-muted)]">
              <th className="px-4 py-2.5 text-start font-medium">Product</th>
              <th className="px-4 py-2.5 text-start font-medium">SKU</th>
              <th className="px-4 py-2.5 text-start font-medium">Supplier</th>
              <th className="px-4 py-2.5 text-end font-medium">Cost</th>
              <th className="px-4 py-2.5 text-end font-medium">Selling price</th>
              <th className="px-4 py-2.5 text-start font-medium">Stock</th>
              <th className="px-4 py-2.5 text-start font-medium">Storefront</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--nx-border-subtle)]">
            {products.map((product) => (
              <tr key={product.id}>
                <td className="px-4 py-2.5">
                  <span className="text-[var(--nx-text)]">{product.name}</span>
                  {product.category && (
                    <span className="ms-2 text-[0.6875rem] text-[var(--nx-text-subtle)]">
                      {product.category}
                    </span>
                  )}
                </td>
                <td className="px-4 py-2.5 font-mono text-[0.75rem] text-[var(--nx-text-muted)]">
                  {product.sku}
                </td>
                <td className="px-4 py-2.5 text-[var(--nx-text-secondary)]">
                  {product.supplier}
                </td>
                <td className="px-4 py-2.5 text-end tabular-nums text-[var(--nx-text-secondary)]">
                  {product.unitPrice.toFixed(2)} {product.currency}
                </td>
                <td className="px-4 py-2.5 text-end tabular-nums text-[var(--nx-text)]">
                  {product.sellingPrice === null
                    ? "—"
                    : `${product.sellingPrice.toFixed(2)} ${product.currency}`}
                </td>
                <td className="px-4 py-2.5">
                  <StatusBadge
                    tone={
                      product.stockStatus === "in_stock"
                        ? "success"
                        : product.stockStatus === "out_of_stock"
                          ? "error"
                          : "neutral"
                    }
                    dot
                  >
                    {product.stockStatus.replace(/_/g, " ")}
                  </StatusBadge>
                </td>
                <td className="px-4 py-2.5">
                  <StatusBadge tone={product.listed ? "success" : "neutral"}>
                    {product.listed ? "Listed" : "Not listed"}
                  </StatusBadge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
