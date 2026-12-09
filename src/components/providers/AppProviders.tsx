"use client";

import type { ReactNode } from "react";
import { ThemeProvider } from "./ThemeProvider";
import { I18nProvider } from "./I18nProvider";
import { ToastProvider } from "@/components/ui/Toast";
import type { Locale } from "@/lib/i18n/translations";

/**
 * Composes the global client providers. Order matters: the toast provider
 * renders a viewport, and both theme and locale affect the document root.
 */
export function AppProviders({
  children,
  initialLocale,
}: {
  children: ReactNode;
  initialLocale: Locale;
}) {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale={initialLocale}>
        <ToastProvider>{children}</ToastProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
