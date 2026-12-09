"use client";

import { useI18n } from "@/components/providers/I18nProvider";
import { Dropdown } from "@/components/ui/Dropdown";
import { LOCALE_LABEL, LOCALES, type Locale } from "@/lib/i18n/translations";

/**
 * Language control shared by the console, the sign-in page and the storefront.
 * The choice is stored in the readable `nexus_locale` cookie.
 */
export function LanguageSwitcher() {
  const { locale, setLocale, t } = useI18n();

  return (
    <Dropdown
      label={t("header.language")}
      trigger={
        <span className="flex h-9 items-center gap-1.5 rounded-[9px] px-2.5 text-[0.8125rem] font-medium text-[var(--nx-text-secondary)] transition hover:bg-[var(--nx-surface-elevated)] hover:text-[var(--nx-text)]">
          <svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden>
            <circle cx="10" cy="10" r="7.25" stroke="currentColor" strokeWidth="1.4" />
            <path
              d="M2.75 10h14.5M10 2.75c1.9 2 2.9 4.5 2.9 7.25S11.9 15.25 10 17.25c-1.9-2-2.9-4.5-2.9-7.25S8.1 4.75 10 2.75Z"
              stroke="currentColor"
              strokeWidth="1.4"
            />
          </svg>
          <span>{LOCALE_LABEL[locale]}</span>
        </span>
      }
      items={LOCALES.map((code: Locale) => ({
        id: code,
        label: LOCALE_LABEL[code],
        description: code === "ar" ? t("locale.dir.rtl") : t("locale.dir.ltr"),
        onSelect: () => setLocale(code),
      }))}
    />
  );
}
