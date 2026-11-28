import Link from "next/link";
import { ProductCard } from "@/components/storefront/ProductCard";
import { getCatalog } from "@/modules/storefront/catalog";

export const dynamic = "force-dynamic";

/**
 * Storefront home page.
 *
 * The catalogue is read from the database. If no products have been published
 * yet the page says so plainly rather than showing placeholders.
 */
export default async function StorefrontHome() {
  const catalog = await getCatalog({ pageSize: 6 });

  const hasProducts = catalog.total > 0;

  return (
    <div>
      {/* Hero */}
      <section className="border-b border-[var(--nx-border)] bg-[var(--nx-bg-subtle)]">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <div className="max-w-2xl">
            <p className="nx-eyebrow">NEXUS AI CORPORATION</p>
            <h1 className="mt-4 text-4xl font-semibold leading-[1.1] tracking-[-0.02em] text-[var(--nx-text)] sm:text-5xl">
              Digital products,
              <br />
              delivered under control.
            </h1>
            <p className="mt-5 max-w-lg text-[0.9375rem] leading-relaxed text-[var(--nx-text-muted)]">
              Every order is verified, approved and audited before delivery. Pay by bank transfer
              and track your order from placement to fulfilment.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/storefront/catalog"
                className="inline-flex h-11 items-center rounded-[10px] bg-[var(--nx-accent)] px-5 text-sm font-medium text-[var(--nx-accent-fg)] transition hover:bg-[var(--nx-accent-hover)]"
              >
                Browse the catalogue
              </Link>
              <Link
                href="/storefront/track"
                className="inline-flex h-11 items-center rounded-[10px] border border-[var(--nx-border-strong)] px-5 text-sm font-medium text-[var(--nx-text-secondary)] transition hover:border-[var(--nx-accent-border)] hover:text-[var(--nx-text)]"
              >
                Track an order
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Catalogue preview */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-[var(--nx-text)]">
              Featured products
            </h2>
            <p className="mt-1 text-sm text-[var(--nx-text-muted)]">
              {catalog.total > 0
                ? `${catalog.total} product${catalog.total === 1 ? "" : "s"} available`
                : "No products have been published yet"}
            </p>
          </div>

          {catalog.total > 0 && (
            <Link
              href="/storefront/catalog"
              className="text-sm font-medium text-[var(--nx-accent)] transition hover:underline"
            >
              View all →
            </Link>
          )}
        </div>

        {hasProducts ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {catalog.items.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="nx-panel px-6 py-14 text-center">
            <p className="text-sm font-medium text-[var(--nx-text)]">The catalogue is empty</p>
            <p className="mx-auto mt-1.5 max-w-sm text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
              Products appear here once they have been published. Please check back shortly or
              contact support for availability.
            </p>
          </div>
        )}
      </section>

      {/* How it works */}
      <section className="border-t border-[var(--nx-border)] bg-[var(--nx-bg-subtle)]">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 className="text-lg font-semibold tracking-tight text-[var(--nx-text)]">
            How ordering works
          </h2>

          <ol className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                title: "Place your order",
                body: "Add products to your cart and check out with your email address.",
              },
              {
                title: "Transfer the payment",
                body: "Follow the bank transfer instructions shown on your order confirmation.",
              },
              {
                title: "We verify the transfer",
                body: "A finance operator reconciles the transfer against our bank records.",
              },
              {
                title: "Delivery after approval",
                body: "Your product is delivered only once an administrator approves it.",
              },
            ].map((step, index) => (
              <li key={step.title}>
                <span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--nx-accent-muted)] text-xs font-semibold text-[var(--nx-accent)]">
                  {index + 1}
                </span>
                <h3 className="mt-3 text-sm font-medium text-[var(--nx-text)]">{step.title}</h3>
                <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
                  {step.body}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}
