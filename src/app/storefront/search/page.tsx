import { ProductCard } from "@/components/storefront/ProductCard";
import { getCatalog } from "@/modules/storefront/catalog";

export const dynamic = "force-dynamic";

interface SearchPageProps {
  searchParams: Promise<{ q?: string }>;
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const { q } = await searchParams;
  const query = q?.trim() ?? "";

  const catalog = await getCatalog({ query, pageSize: 24 });

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--nx-text)]">Search</h1>
        <p className="mt-1.5 text-sm text-[var(--nx-text-muted)]">
          {query
            ? `${catalog.total} result${catalog.total === 1 ? "" : "s"} for “${query}”`
            : "Enter a search term to find products."}
        </p>
      </header>

      <form action="/storefront/search" method="get" className="mb-8 flex gap-2">
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search products…"
          aria-label="Search products"
          className="h-11 w-full rounded-[10px] border border-[var(--nx-border-strong)] bg-[var(--nx-surface-inset)] px-3.5 text-sm text-[var(--nx-text)] placeholder:text-[var(--nx-text-subtle)] transition-[border-color,box-shadow] focus:border-[var(--nx-accent)] focus:outline-none focus:shadow-[0_0_0_3px_var(--nx-ring)]"
        />
        <button
          type="submit"
          className="h-11 shrink-0 rounded-[10px] bg-[var(--nx-accent)] px-5 text-sm font-medium text-[var(--nx-accent-fg)] transition hover:bg-[var(--nx-accent-hover)]"
        >
          Search
        </button>
      </form>

      {catalog.items.length === 0 ? (
        <div className="nx-panel px-6 py-16 text-center">
          <p className="text-sm font-medium text-[var(--nx-text)]">
            {query ? "No products matched your search" : "The catalogue is empty"}
          </p>
          <p className="mx-auto mt-1.5 max-w-sm text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
            {query
              ? "Try a different term, or browse the full catalogue."
              : "Products appear here once they have been published."}
          </p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {catalog.items.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
