import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PUBLIC_PRODUCT_SELECT } from "@/modules/storefront/catalog";
import { getCart } from "@/modules/storefront/cart";
import { getCartToken } from "@/modules/storefront/session";
import { CartClient } from "@/components/storefront/CartClient";
import { getCopy } from "@/lib/i18n/copy";
import { presentDeliveryInstructions, presentProductTitle } from "@/lib/i18n/storefront-copy";

export const dynamic = "force-dynamic";

export default async function CartPage() {
  const { locale, t } = await getCopy();
  const token = await getCartToken();
  const cart = token ? await getCart(token) : null;

  if (!cart || cart.lines.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <div className="nx-panel px-6 py-16 text-center">
          <p className="text-sm font-medium text-[var(--nx-text)]">{t("store.cart.empty")}</p>
          <p className="mx-auto mt-1.5 max-w-sm text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
            {t("store.cart.emptyHint")}
          </p>
          <Link
            href="/storefront/catalog"
            className="mt-6 inline-flex h-10 items-center rounded-[10px] bg-[var(--nx-accent)] px-4 text-sm font-medium text-[var(--nx-accent-fg)] transition hover:bg-[var(--nx-accent-hover)]"
          >
            {t("store.browse")}
          </Link>
        </div>
      </div>
    );
  }

  // Re-read live availability so an out-of-stock item is flagged before
  // checkout rather than at payment time.
  const liveItems = await prisma.storefrontProduct.findMany({
    where: { id: { in: cart.lines.map((line) => line.product.id) } },
    select: { ...PUBLIC_PRODUCT_SELECT, active: true },
  });
  const liveById = new Map(liveItems.map((item) => [item.id, item]));

  const lines = cart.lines.map((line) => {
    const live = liveById.get(line.product.id);
    return {
      id: line.id,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      lineTotal: line.lineTotal,
      currency: line.product.currency,
      title: presentProductTitle(locale, line.product.title, live?.slug ?? line.product.slug),
      slug: live?.slug ?? line.product.slug,
      imageUrl: live?.imageUrl ?? line.product.imageUrl,
      available: live?.active === true && live?.inStock === true,
      deliveryInstructions: presentDeliveryInstructions(
        locale,
        live?.deliveryInstructions ?? line.product.deliveryInstructions,
        live?.slug ?? line.product.slug,
        line.product.title,
      ),
    };
  });

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight text-[var(--nx-text)]">{t("store.cart.title")}</h1>
      <p className="mt-1.5 text-sm text-[var(--nx-text-muted)]">
        {cart.itemCount === 1 ? t("store.cart.itemsOne") : t("store.cart.items", { count: cart.itemCount })}
      </p>

      <div className="mt-8">
        <CartClient
          lines={lines}
          subtotal={cart.subtotal}
          currency={cart.currency}
        />
      </div>
    </div>
  );
}
