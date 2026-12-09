import type { MoneyLike } from "@/lib/money";
import { formatMoney } from "@/lib/i18n/format";
import { getCopy } from "@/lib/i18n/copy";
import { stockStatusLabel } from "@/lib/i18n/labels";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface ProductRow {
  id: string;
  name: string;
  sku: string;
  category: string | null;
  supplier: string;
  unitPrice: MoneyLike;
  /** Plan rows have no supplier purchase cost. The selling price stays unchanged. */
  costStatus: "RECORDED" | "NOT_RECORDED";
  sellingPrice: MoneyLike;
  currency: string;
  stockStatus: string;
  listed: boolean;
}

/**
 * The product catalogue table.
 */
export async function ProductTable({ products }: { products: ProductRow[] }) {
  const { locale, t } = await getCopy();
  return (
    <section className="nx-panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-[0.8125rem]">
          <thead>
            <tr className="border-b border-[var(--nx-border)] text-xs text-[var(--nx-text-muted)]">
              <th className="px-4 py-2.5 text-start font-medium">{t("common.product")}</th>
              <th className="px-4 py-2.5 text-start font-medium">SKU</th>
              <th className="px-4 py-2.5 text-start font-medium">{t("common.supplier")}</th>
              <th className="px-4 py-2.5 text-end font-medium">{t("common.cost")}</th>
              <th className="px-4 py-2.5 text-end font-medium">{t("common.sellingPrice")}</th>
              <th className="px-4 py-2.5 text-start font-medium">{t("common.stock")}</th>
              <th className="px-4 py-2.5 text-start font-medium">{t("common.storefront")}</th>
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
                  {product.costStatus === "NOT_RECORDED"
                    ? t("finance.costNotRecorded")
                    : formatMoney(locale, product.unitPrice, product.currency)}
                </td>
                <td className="px-4 py-2.5 text-end tabular-nums text-[var(--nx-text)]">
                  {product.sellingPrice === null
                    ? "—"
                    : formatMoney(locale, product.sellingPrice, product.currency)}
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
                    {stockStatusLabel(locale, product.stockStatus)}
                  </StatusBadge>
                </td>
                <td className="px-4 py-2.5">
                  <StatusBadge tone={product.listed ? "success" : "neutral"}>
                    {product.listed ? t("product.listed") : t("product.notListed")}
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
