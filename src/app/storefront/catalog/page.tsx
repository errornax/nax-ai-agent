import Link from "next/link";
import { ProductCard } from "@/components/storefront/ProductCard";
import { getCatalog } from "@/modules/storefront/catalog";

export const dynamic = "force-dynamic";

interface CatalogPageProps {
  searchParams: Promise<{ category?: string; page?: string }>;
}

export default async function CatalogPage({ searchParams }: CatalogPageProps) {
  const params = await searchParams;
  const page = Number(params.page ?? "1") || 1;
  const category = params.category?.trim() || undefined;

  const catalog = await getCatalog({ category, page, pageSize: 12 });

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--nx-text)]">
          Product catalogue
        </h1>
        <p className="mt-1.5 text-sm text-[var(--nx-text-muted)]">
          {catalog.total} product{catalog.total === 1 ? "" : "s"}
          {category ? ` in ${category}` : ""} · all prices in SAR
        </p>
      </header>

      {catalog.categories.length > 0 && (
        <nav className="mb-6 flex flex-wrap gap-2" aria-label="Categories">
          <Link
            href="/storefront/catalog"
            className={`rounded-[8px] border px-3 py-1.5 text-xs font-medium transition ${
              !category
                ? "border-[var(--nx-accent-border)] bg-[var(--nx-accent-muted)] text-[var(--nx-accent)]"
                : "border-[var(--nx-border-strong)] text-[var(--nx-text-secondary)] hover:border-[var(--nx-accent-border)]"
            }`}
          >
            All
          </Link>
          {catalog.categories.map((item) => (
            <Link
              key={item}
              href={`/storefront/catalog?category=${encodeURIComponent(item)}`}
              className={`rounded-[8px] border px-3 py-1.5 text-xs font-medium transition ${
                category === item
                  ? "border-[var(--nx-accent-border)] bg-[var(--nx-accent-muted)] text-[var(--nx-accent)]"
                  : "border-[var(--nx-border-strong)] text-[var(--nx-text-secondary)] hover:border-[var(--nx-accent-border)]"
              }`}
            >
              {item}
            </Link>
          ))}
        </nav>
      )}

      {catalog.items.length === 0 ? (
        <div className="nx-panel px-6 py-16 text-center">
          <p className="text-sm font-medium text-[var(--nx-text)]">No products found</p>
          <p className="mx-auto mt-1.5 max-w-sm text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
            {category
              ? "There are no products in this category yet."
              : "The catalogue has not been published yet."}
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {catalog.items.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>

          {catalog.pageCount > 1 && (
            <nav className="mt-8 flex items-center justify-center gap-2" aria-label="Pagination">
              {Array.from({ length: catalog.pageCount }).map((_, index) => {
                const pageNumber = index + 1;
                const href = pageNumber === 1
                  ? `/storefront/catalog${category ? `?category=${encodeURIComponent(category)}` : ""}`
                  : `/storefront/catalog?page=${pageNumber}${category ? `&category=${encodeURIComponent(category)}` : ""}`;

                return (
                  <Link
                    key={pageNumber}
                    href={href}
                    aria-current={pageNumber === catalog.page ? "page" : undefined}
                    className={`grid h-9 w-9 place-items-center rounded-[8px] border text-xs font-medium transition ${
                      pageNumber === catalog.page
                        ? "border-[var(--nx-accent)] bg-[var(--nx-accent-muted)] text-[var(--nx-accent)]"
                        : "border-[var(--nx-border-strong)] text-[var(--nx-text-secondary)] hover:border-[var(--nx-accent-border)]"
                    }`}
                  >
                    {pageNumber}
                  </Link>
                );
              })}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
