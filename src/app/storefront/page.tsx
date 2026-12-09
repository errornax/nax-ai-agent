import Link from "next/link";
import { NaxContact, NaxHero, NaxOffering } from "@/components/storefront/NaxHome";
import { ProductCard } from "@/components/storefront/ProductCard";
import { getCatalog } from "@/modules/storefront/catalog";
import { getCopy } from "@/lib/i18n/copy";
import { textFor, claudeCodeCatalogueNote, claudeCodeSections } from "@/lib/storefront/nax-offering";

export const dynamic = "force-dynamic";

/**
 * Storefront home page.
 *
 * The catalogue is read from the database. If no products have been published
 * yet the page says so plainly rather than showing placeholders.
 */
export default async function StorefrontHome() {
  const { locale, t } = await getCopy();
  const catalog = await getCatalog({ pageSize: 12 });

  const hasProducts = catalog.total > 0;

  return (
    <div>
      <NaxHero locale={locale} />
      <NaxOffering locale={locale} />

      <section id="catalogue" className="scroll-mt-20 border-t border-[var(--nx-border)] bg-[var(--nx-bg-subtle)]">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-[var(--nx-text)]">
              {textFor(locale, claudeCodeSections.catalogue)}
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--nx-text-muted)]">
              {textFor(locale, claudeCodeCatalogueNote)}
              {catalog.total > 0 ? ` ${t("store.available", { count: catalog.total })}` : ` ${t("store.nonePublished")}`}
            </p>
          </div>

          {catalog.total > 0 && (
            <Link
              href="/storefront/catalog"
              className="text-sm font-medium text-[var(--nx-accent)] transition hover:underline"
            >
              {t("common.viewAll")}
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
            <p className="text-sm font-medium text-[var(--nx-text)]">{t("store.emptyTitle")}</p>
            <p className="mx-auto mt-1.5 max-w-sm text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
              {t("store.emptyBody")}
            </p>
          </div>
        )}
        </div>
      </section>

      {/* How it works */}
      <section className="border-t border-[var(--nx-border)]">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 className="text-lg font-semibold tracking-tight text-[var(--nx-text)]">
            {t("store.how")}
          </h2>

          <ol className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { title: t("store.step1.title"), body: t("store.step1.body") },
              { title: t("store.step2.title"), body: t("store.step2.body") },
              { title: t("store.step3.title"), body: t("store.step3.body") },
              { title: t("store.step4.title"), body: t("store.step4.body") },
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

      <NaxContact locale={locale} />
    </div>
  );
}
