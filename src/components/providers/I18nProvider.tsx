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
import {
  catalogues,
  LOCALE_DIRECTION,
  type Locale,
  type TranslationKey,
} from "@/lib/i18n/translations";

interface I18nContextValue {
  locale: Locale;
  direction: "ltr" | "rtl";
  setLocale: (locale: Locale) => void;
  t: (key: TranslationKey) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

const LOCALE_KEY = "nexus.locale";

export function I18nProvider({
  children,
  initialLocale = "en",
}: {
  children: ReactNode;
  initialLocale?: Locale;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  useEffect(() => {
    const stored = window.localStorage.getItem(LOCALE_KEY);
    if (stored === "en" || stored === "ar") {
      setLocaleState(stored);
    }
  }, []);

  /**
   * Direction is set on the document root so that the whole tree inherits it.
   * The layout uses logical CSS properties (`ms-`, `me-`, `start-`, `end-`,
   * `text-start`), so a direction change re-flows the UI without any
   * component needing direction-specific variants.
   */
  useEffect(() => {
    const direction = LOCALE_DIRECTION[locale];
    document.documentElement.lang = locale;
    document.documentElement.dir = direction;
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    window.localStorage.setItem(LOCALE_KEY, next);
  }, []);

  const t = useCallback(
    (key: TranslationKey) => catalogues[locale][key] ?? catalogues.en[key] ?? key,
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
export function useTranslation(): (key: TranslationKey) => string {
  return useI18n().t;
}
