import Link from "next/link";
import { notFound } from "next/navigation";
import { getProductBySlug, getRelatedProducts } from "@/modules/storefront/catalog";
import { ProductCard } from "@/components/storefront/ProductCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { AddToCartButton } from "@/components/storefront/AddToCartButton";

export const dynamic = "force-dynamic";

const PRODUCT_TYPE_LABELS: Record<string, string> = {
  instant: "Instant delivery",
  manual: "Manual processing",
  scheduled: "Scheduled",
};

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product) notFound();

  const related = await getRelatedProducts(product.id, product.category);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <nav className="mb-6 text-xs text-[var(--nx-text-muted)]">
        <Link href="/storefront" className="transition hover:text-[var(--nx-text)]">
          Home
        </Link>
        {" / "}
        <Link href="/storefront/catalog" className="transition hover:text-[var(--nx-text)]">
          Catalogue
        </Link>
        {" / "}
        <span className="text-[var(--nx-text-secondary)]">{product.title}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-2">
        {/* Image */}
        <div className="nx-panel overflow-hidden">
          <div className="aspect-[4/3] w-full bg-[var(--nx-surface-inset)]">
            {product.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={product.imageUrl}
                alt={product.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="grid h-full w-full place-items-center text-[var(--nx-text-subtle)]">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <rect x="3" y="4.5" width="18" height="15" rx="2" stroke="currentColor" strokeWidth="1.2" />
                  <path d="m4 16.5 4.5-4.5 3.5 3.5 3-3 5 5" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
                  <circle cx="9" cy="9.5" r="1.4" stroke="currentColor" strokeWidth="1.2" />
                </svg>
              </div>
            )}
          </div>
        </div>

        {/* Details */}
        <div>
          <p className="nx-eyebrow">{product.category}</p>
          <h1 className="mt-2 text-2xl font-semibold leading-tight tracking-tight text-[var(--nx-text)]">
            {product.title}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <StatusBadge tone={product.inStock ? "success" : "error"} dot>
              {product.inStock ? "In stock" : "Out of stock"}
            </StatusBadge>
            <StatusBadge tone="neutral">
              {PRODUCT_TYPE_LABELS[product.productType] ?? product.productType}
            </StatusBadge>
            {product.supplierReference && (
              <StatusBadge tone="neutral">Ref {product.supplierReference}</StatusBadge>
            )}
          </div>

          <p className="mt-5 text-3xl font-semibold tabular-nums tracking-tight text-[var(--nx-text)]">
            {product.sellingPrice.toFixed(2)}
            <span className="ms-2 text-sm font-normal text-[var(--nx-text-muted)]">
              {product.currency}
            </span>
          </p>

          {product.description && (
            <div className="mt-6 space-y-3 text-[0.9375rem] leading-relaxed text-[var(--nx-text-secondary)]">
              {product.description.split("\n\n").map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          )}

          {product.deliveryInstructions && (
            <div className="mt-6 rounded-[12px] border border-[var(--nx-border)] bg-[var(--nx-surface-inset)] p-4">
              <p className="nx-eyebrow">Delivery instructions</p>
              <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-[var(--nx-text-secondary)]">
                {product.deliveryInstructions}
              </p>
            </div>
          )}

          <div className="mt-6">
            <AddToCartButton
              productId={product.id}
              disabled={!product.inStock}
              maxQuantity={20}
            />
          </div>

          <p className="mt-4 text-xs leading-relaxed text-[var(--nx-text-muted)]">
            Payment is made by bank transfer. Your order is confirmed once payment is received and
            verified — not automatically at checkout.
          </p>
        </div>
      </div>

      {related.length > 0 && (
        <section className="mt-14 border-t border-[var(--nx-border)] pt-10">
          <h2 className="text-lg font-semibold tracking-tight text-[var(--nx-text)]">
            More in {product.category}
          </h2>
          <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
