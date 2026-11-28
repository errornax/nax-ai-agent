import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCart } from "@/modules/storefront/cart";
import { getCartToken } from "@/modules/storefront/session";
import { CheckoutClient } from "@/components/storefront/CheckoutClient";
import { getPaymentInstructions } from "@/modules/payments/instructions";

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const token = await getCartToken();
  const cart = token ? await getCart(token) : null;

  if (!cart || cart.lines.length === 0) {
    redirect("/storefront/cart");
  }

  // Payment instructions are administrator-configured. If they have not been
  // set yet, the checkout still works but the confirmation will state that
  // instructions are pending — nothing is invented here.
  const instructions = await getPaymentInstructions();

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
      <h1 className="text-2xl font-semibold tracking-tight text-[var(--nx-text)]">Checkout</h1>
      <p className="mt-1.5 text-sm text-[var(--nx-text-muted)]">
        Enter your details and choose how you will pay.
      </p>

      <CheckoutClient
        lines={cart.lines.map((line) => ({
          id: line.id,
          title: line.product.title,
          quantity: line.quantity,
          lineTotal: line.lineTotal,
        }))}
        subtotal={cart.subtotal}
        currency={cart.currency}
        unavailableTitles={unavailable.map((line) => line.product.title)}
        instructionsAvailable={instructions.configured}
      />
    </div>
  );
}
