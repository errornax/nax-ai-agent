import Link from "next/link";
import { formatMoney } from "@/lib/i18n/format";
import { getRequestLocale } from "@/lib/i18n/request-locale";
import { productTypeLabel } from "@/lib/i18n/labels";
import { translate } from "@/lib/i18n/locale";
import { presentStorefront } from "@/lib/i18n/storefront-copy";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { PublicProduct } from "@/modules/storefront/catalog";

/**
 * Catalogue card. Shows only customer-visible fields — the supplier cost is
 * never part of `PublicProduct`.
 */
export async function ProductCard({ product }: { product: PublicProduct }) {
  const locale = await getRequestLocale();
  const shown = presentStorefront(locale, product);
  return (
    <article className="nx-panel group flex flex-col overflow-hidden transition hover:border-[var(--nx-accent-border)]">
      <Link href={`/storefront/products/${product.slug}`} className="flex flex-1 flex-col">
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--nx-surface-inset)]">
          {product.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={product.imageUrl}
              alt={shown.title}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="grid h-full w-full place-items-center text-[var(--nx-text-subtle)]">
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden>
                <rect x="3" y="4.5" width="18" height="15" rx="2" stroke="currentColor" strokeWidth="1.3" />
                <path d="m4 16.5 4.5-4.5 3.5 3.5 3-3 5 5" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                <circle cx="9" cy="9.5" r="1.4" stroke="currentColor" strokeWidth="1.3" />
              </svg>
            </div>
          )}

          <div className="absolute start-3 top-3 flex flex-wrap gap-1.5">
            {!product.inStock && <StatusBadge tone="error">{translate(locale, "common.outOfStock")}</StatusBadge>}
            {product.inStock && <StatusBadge tone="success">{translate(locale, "common.inStock")}</StatusBadge>}
          </div>
        </div>

        <div className="flex flex-1 flex-col p-4">
          <p className="nx-eyebrow">{shown.category}</p>

          <h3 className="mt-1.5 text-sm font-semibold leading-snug text-[var(--nx-text)] transition group-hover:text-[var(--nx-accent)]">
            {shown.title}
          </h3>

          {shown.shortDescription && (
            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--nx-text-muted)]">
              {shown.shortDescription}
            </p>
          )}

          <div className="mt-auto pt-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-lg font-semibold tabular-nums tracking-tight text-[var(--nx-text)]">
                  {formatMoney(locale, product.sellingPrice, product.currency)}
                </p>
                <p className="mt-0.5 text-[0.6875rem] text-[var(--nx-text-subtle)]">
                  {productTypeLabel(locale, product.productType)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </Link>
    </article>
  );
}
