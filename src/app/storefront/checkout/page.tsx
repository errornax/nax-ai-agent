import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCart } from "@/modules/storefront/cart";
import { getCartToken } from "@/modules/storefront/session";
import { CheckoutClient } from "@/components/storefront/CheckoutClient";
import { PlanCheckoutClient } from "@/components/storefront/PlanCheckoutClient";
import { listActiveTransferAccounts } from "@/modules/payments/transfer-accounts";
import { getCopy } from "@/lib/i18n/copy";
import { formatMoney } from "@/lib/i18n/format";
import { presentProductTitle } from "@/lib/i18n/storefront-copy";
import { planById, textFor } from "@/lib/storefront/nax-offering";

export const dynamic = "force-dynamic";

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>;
}) {
  const { locale, t } = await getCopy();
  const { plan: planId } = await searchParams;
  const plan = planId ? planById(planId) : undefined;
  if (plan) {
    const accounts = await listActiveTransferAccounts();
    return (
      <div className="mx-auto max-w-xl px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--nx-text)]">{t("sale.checkoutTitle")}</h1>
        <PlanCheckoutClient
          planId={plan.id}
          planName={textFor(locale, plan.name)}
          priceLabel={formatMoney(locale, plan.priceSar, "SAR")}
          accounts={accounts.map((account) => ({ id: account.id, name: account.name }))}
        />
      </div>
    );
  }

  const token = await getCartToken();
  const cart = token ? await getCart(token) : null;

  if (!cart || cart.lines.length === 0) {
    redirect("/storefront/cart");
  }

  // Use TransferAccount for payment selection (same as plan checkout).
  const accounts = await listActiveTransferAccounts();

  const liveItems = await prisma.storefrontProduct.findMany({
    where: { id: { in: cart.lines.map((line) => line.product.id) } },
    select: { id: true, active: true, inStock: true },
  });
  const liveById = new Map(liveItems.map((item) => [item.id, item]));

  const unavailable = cart.lines.filter(
    (line) => liveById.get(line.product.id)?.active !== true || liveById.get(line.product.id)?.inStock !== true,
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight text-[var(--nx-text)]">{t("store.checkout.title")}</h1>
      <p className="mt-1.5 text-sm text-[var(--nx-text-muted)]">{t("store.checkout.subtitle")}</p>

      <CheckoutClient
        lines={cart.lines.map((line) => ({
          id: line.id,
          title: presentProductTitle(locale, line.product.title, line.product.slug),
          quantity: line.quantity,
          lineTotal: line.lineTotal,
        }))}
        subtotal={cart.subtotal}
        currency={cart.currency}
        unavailableTitles={unavailable.map((line) =>
          presentProductTitle(locale, line.product.title, line.product.slug),
        )}
        instructionsAvailable={accounts.length > 0}
        accounts={accounts.map((account) => ({ id: account.id, name: account.name }))}
      />
    </div>
  );
}
