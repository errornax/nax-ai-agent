import type { Metadata } from "next";
import { StorefrontShell } from "@/components/storefront/StorefrontShell";
import { getCopy } from "@/lib/i18n/copy";
import { getCartItemCount } from "@/modules/storefront/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getCopy();
  return {
    title: {
      absolute: t("meta.storeTitle"),
      template: `%s · ${t("store.brand")}`,
    },
    description: t("meta.storeDescription"),
  };
}

export const dynamic = "force-dynamic";

/**
 * Public storefront layout. Deliberately separate from the authenticated
 * application shell — customers never see the operations console.
 */
export default async function StorefrontLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cartItemCount = await getCartItemCount();

  return <StorefrontShell cartItemCount={cartItemCount}>{children}</StorefrontShell>;
}
