import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { AppProviders } from "@/components/providers/AppProviders";
import { arabicFont } from "@/lib/i18n/font";
import { getCopy } from "@/lib/i18n/copy";
import { documentLocale, LOCALE_COOKIE_NAME } from "@/lib/i18n/locale";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getCopy();
  return {
    title: {
      default: t("meta.appTitle"),
      template: `%s · ${t("meta.brand")}`,
    },
    description: t("meta.appDescription"),
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0c10" },
    { media: "(prefers-color-scheme: light)", color: "#f6f7f9" },
  ],
};

export const dynamic = "force-dynamic";

/**
 * The root layout provides the global client providers only.
 *
 * The authenticated application shell lives in the `(app)` route group, so
 * the login and setup pages render without the sidebar.
 */
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const { lang, dir } = documentLocale(store.get(LOCALE_COOKIE_NAME)?.value);

  return (
    <html lang={lang} dir={dir} className={arabicFont.variable} suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <AppProviders initialLocale={lang}>{children}</AppProviders>
      </body>
    </html>
  );
}
