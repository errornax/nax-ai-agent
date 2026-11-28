import type { Metadata, Viewport } from "next";
import { AppProviders } from "@/components/providers/AppProviders";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "NEXUS AI Corporation",
    template: "%s · NEXUS AI",
  },
  description:
    "NEXUS AI Corporation — AI-powered digital products company: virtual 3D office, AI employees, storefront, procurement and finance workflows.",
};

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
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
