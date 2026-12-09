"use client";

import Link from "next/link";
import { useTranslation } from "@/components/providers/I18nProvider";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

/**
 * Breadcrumb trail. Uses `dir="auto"` on the labels so a mixed
 * English/Arabic trail reads correctly in both directions.
 */
export function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  const t = useTranslation();

  return (
    <nav aria-label={t("common.breadcrumb")} className="min-w-0">
      <ol className="flex flex-wrap items-center gap-1 text-[0.75rem] text-[var(--nx-text-muted)]">
        <li className="flex items-center gap-1">
          <Link href="/dashboard" className="transition hover:text-[var(--nx-text)]">
            {t("breadcrumb.home")}
          </Link>
        </li>

        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`} className="flex items-center gap-1">
              <span className="text-[var(--nx-text-subtle)]" aria-hidden>
                /
              </span>
              {item.href && !isLast ? (
                <Link
                  href={item.href}
                  className="transition hover:text-[var(--nx-text)]"
                  dir="auto"
                >
                  {item.label}
                </Link>
              ) : (
                <span className="text-[var(--nx-text-secondary)]" aria-current="page" dir="auto">
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
