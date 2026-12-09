"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  DEFAULT_LOCALE,
  localeStorageKey,
  readLocaleCookie,
  serializeLocaleCookie,
  translate,
  type TranslationValues,
} from "@/lib/i18n/locale";
import { LOCALE_DIRECTION, type Locale, type TranslationKey } from "@/lib/i18n/translations";

interface I18nContextValue {
  locale: Locale;
  direction: "ltr" | "rtl";
  setLocale: (locale: Locale) => void;
  t: (key: TranslationKey, values?: TranslationValues) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({
  children,
  initialLocale = DEFAULT_LOCALE,
}: {
  children: ReactNode;
  initialLocale?: Locale;
}) {
  const router = useRouter();
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  const setLocale = useCallback(
    (next: Locale) => {
      setLocaleState(next);
      window.localStorage.setItem(localeStorageKey(), next);
      const secure = window.location.protocol === "https:";
      document.cookie = serializeLocaleCookie(next, secure);
      router.refresh();
    },
    [router],
  );

  // A preference saved before the cookie existed is adopted once. When the
  // cookie is already present, the server render is the source of truth.
  useEffect(() => {
    const stored = window.localStorage.getItem(localeStorageKey());
    const cookie = readLocaleCookie(document.cookie);

    if (!cookie && (stored === "en" || stored === "ar") && stored !== locale) {
      setLocale(stored);
      return;
    }

    window.localStorage.setItem(localeStorageKey(), locale);
  }, [locale, setLocale]);

  // The server sets lang and dir on the first response. This keeps them
  // aligned when the visitor switches language without a full reload.
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = LOCALE_DIRECTION[locale];
  }, [locale]);

  const t = useCallback(
    (key: TranslationKey, values?: TranslationValues) => translate(locale, key, values),
    [locale],
  );

  const value = useMemo(
    () => ({ locale, direction: LOCALE_DIRECTION[locale], setLocale, t }),
    [locale, setLocale, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used within an I18nProvider.");
  return context;
}

/** Convenience hook for components that only need the translate function. */
export function useTranslation(): (key: TranslationKey, values?: TranslationValues) => string {
  return useI18n().t;
}
