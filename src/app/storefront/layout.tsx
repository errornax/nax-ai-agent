import type { Metadata } from "next";
import { StorefrontShell } from "@/components/storefront/StorefrontShell";
import { getCartItemCount } from "@/modules/storefront/session";

export const metadata: Metadata = {
  title: {
    default: "NEXUS AI — Digital Products",
    template: "%s · NEXUS AI",
  },
  description:
    "Digital products from NEXUS AI Corporation. Instant delivery, secure bank transfer checkout.",
};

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
