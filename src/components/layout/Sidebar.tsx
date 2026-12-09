"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { useTranslation } from "@/components/providers/I18nProvider";
import type { TranslationKey } from "@/lib/i18n/translations";

interface NavItem {
  href: string;
  labelKey: TranslationKey;
  icon: React.ReactNode;
}

interface NavSection {
  titleKey: TranslationKey;
  items: NavItem[];
}

const ICON_CLASS = "h-[1.05rem] w-[1.05rem] shrink-0";

const SECTIONS: NavSection[] = [
  {
    titleKey: "nav.section.operations",
    items: [
      {
        href: "/dashboard",
        labelKey: "nav.overview",
        icon: (
          <svg className={ICON_CLASS} viewBox="0 0 20 20" fill="none" aria-hidden>
            <rect x="2.75" y="2.75" width="6" height="6" rx="1.4" stroke="currentColor" strokeWidth="1.4" />
            <rect x="11.25" y="2.75" width="6" height="6" rx="1.4" stroke="currentColor" strokeWidth="1.4" />
            <rect x="2.75" y="11.25" width="6" height="6" rx="1.4" stroke="currentColor" strokeWidth="1.4" />
            <rect x="11.25" y="11.25" width="6" height="6" rx="1.4" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        ),
      },
      {
        href: "/admin/office",
        labelKey: "nav.office",
        icon: (
          <svg className={ICON_CLASS} viewBox="0 0 20 20" fill="none" aria-hidden>
            <path d="M3 7.5 10 3l7 4.5V16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7.5Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
            <path d="M7.5 17v-5h5v5" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
          </svg>
        ),
      },
      {
        href: "/employees",
        labelKey: "nav.employees",
        icon: (
          <svg className={ICON_CLASS} viewBox="0 0 20 20" fill="none" aria-hidden>
            <circle cx="10" cy="6.5" r="3" stroke="currentColor" strokeWidth="1.4" />
            <path
              d="M4 16.5c0-2.75 2.7-4.5 6-4.5s6 1.75 6 4.5"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </svg>
        ),
      },
      {
        href: "/orders",
        labelKey: "nav.orders",
        icon: (
          <svg className={ICON_CLASS} viewBox="0 0 20 20" fill="none" aria-hidden>
            <path
              d="M4.5 5.5h11v10h-11z"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path d="M7.5 5.5V4.25A1.25 1.25 0 0 1 8.75 3h2.5a1.25 1.25 0 0 1 1.25 1.25V5.5" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        ),
      },
    ],
  },
  {
    titleKey: "nav.section.commerce",
    items: [
      {
        href: "/payments",
        labelKey: "nav.payments",
        icon: (
          <svg className={ICON_CLASS} viewBox="0 0 20 20" fill="none" aria-hidden>
            <rect x="2.75" y="5" width="14.5" height="10" rx="2" stroke="currentColor" strokeWidth="1.4" />
            <path d="M2.75 8.5h14.5" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        ),
      },
      {
        href: "/customers",
        labelKey: "nav.customers",
        icon: (
          <svg className={ICON_CLASS} viewBox="0 0 20 20" fill="none" aria-hidden>
            <circle cx="7.5" cy="7" r="2.5" stroke="currentColor" strokeWidth="1.4" />
            <path d="M3 16c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <path d="M13 5.5a2.5 2.5 0 0 1 0 5M14.5 16c0-1.8-.6-3.2-1.6-4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        ),
      },
      {
        href: "/products",
        labelKey: "nav.products",
        icon: (
          <svg className={ICON_CLASS} viewBox="0 0 20 20" fill="none" aria-hidden>
            <path d="M10 2.75 17 6.5 10 10.25 3 6.5l7-3.75Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
            <path d="M3 6.5v7L10 17.25V10.25M17 6.5v7L10 17.25" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
          </svg>
        ),
      },
    ],
  },
  {
    titleKey: "nav.section.governance",
    items: [
      {
        href: "/agents",
        labelKey: "nav.agents",
        icon: (
          <svg className={ICON_CLASS} viewBox="0 0 20 20" fill="none" aria-hidden>
            <rect x="3.75" y="5.75" width="12.5" height="9.5" rx="2.5" stroke="currentColor" strokeWidth="1.4" />
            <path d="M10 3v2.75M7.5 10.5v1.5M12.5 10.5v1.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <path d="M8 14h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        ),
      },
      {
        href: "/approvals",
        labelKey: "nav.approvals",
        icon: (
          <svg className={ICON_CLASS} viewBox="0 0 20 20" fill="none" aria-hidden>
            <path d="M10 2.75l6 2.5v4.5c0 3.4-2.5 6.1-6 7.5-3.5-1.4-6-4.1-6-7.5V5.25z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
            <path d="M7.5 9.75l1.75 1.75 3.5-3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ),
      },
      {
        href: "/audit",
        labelKey: "nav.audit",
        icon: (
          <svg className={ICON_CLASS} viewBox="0 0 20 20" fill="none" aria-hidden>
            <path d="M4 4h12v12H4z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
            <path d="M7 8h6M7 11h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        ),
      },
      {
        href: "/settings",
        labelKey: "nav.settings",
        icon: (
          <svg className={ICON_CLASS} viewBox="0 0 20 20" fill="none" aria-hidden>
            <circle cx="10" cy="10" r="2.5" stroke="currentColor" strokeWidth="1.4" />
            <path
              d="M10 2.75v2M10 15.25v2M17.25 10h-2M4.75 10h-2M15.07 4.93l-1.42 1.42M6.35 13.65l-1.42 1.42M15.07 15.07l-1.42-1.42M6.35 6.35 4.93 4.93"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </svg>
        ),
      },
    ],
  },
];

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const t = useTranslation();

  return (
    <nav className="flex h-full flex-col" aria-label={t("common.primaryNav")}>
      <div className="nx-scroll flex-1 overflow-y-auto px-3 py-4">
        {SECTIONS.map((section) => (
          <div key={section.titleKey} className="mb-5 last:mb-0">
            <p className="nx-eyebrow px-2.5 pb-2">{t(section.titleKey)}</p>

            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const active =
                  item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={[
                        "group relative flex items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-[0.8125rem]",
                        "transition-colors duration-150",
                        active
                          ? "bg-[var(--nx-accent-muted)] text-[var(--nx-accent)]"
                          : "text-[var(--nx-text-muted)] hover:bg-[var(--nx-surface-elevated)] hover:text-[var(--nx-text)]",
                      ].join(" ")}
                    >
                      {active && (
                        <motion.span
                          layoutId="sidebar-active"
                          className="absolute inset-y-1.5 start-0 w-[2px] rounded-full bg-[var(--nx-accent)]"
                          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                        />
                      )}
                      <span className={active ? "text-[var(--nx-accent)]" : "text-[var(--nx-text-subtle)] group-hover:text-[var(--nx-text-secondary)]"}>
                        {item.icon}
                      </span>
                      <span className="truncate font-medium">{t(item.labelKey)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <div className="border-t border-[var(--nx-border)] p-3">
        <div className="rounded-[10px] border border-[var(--nx-border)] bg-[var(--nx-surface-inset)] p-3">
          <p className="text-[0.75rem] font-medium text-[var(--nx-text-secondary)]">
            {t("app.name")}
          </p>
          <p className="mt-0.5 text-[0.6875rem] leading-relaxed text-[var(--nx-text-muted)]">
            {t("app.tagline")}
          </p>
        </div>
      </div>
    </nav>
  );
}
