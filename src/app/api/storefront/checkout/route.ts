import { cookies } from "next/headers";
import { placeOrder, CheckoutError } from "@/modules/storefront/checkout";
import { clearCart, CART_COOKIE_NAME } from "@/modules/storefront/cart";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );

  if (!csrfValid) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);

  const token = readCartToken(request);
  if (!token) {
    return Response.json({ error: "Your cart is empty." }, { status: 400 });
  }

  try {
    const result = await placeOrder(token, body);

    // The cart is emptied only after the order has been created successfully.
    await clearCart(token);

    const store = await cookies();
    store.delete(CART_COOKIE_NAME);

    return Response.json({
      ok: true,
      reference: result.reference,
      accessCode: result.accessCode,
      totalAmount: result.totalAmount,
      currency: result.currency,
      itemCount: result.itemCount,
    });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    return Response.json({ error: "Could not place the order." }, { status: 500 });
  }
}

function readCartToken(request: Request): string | null {
  const header = request.headers.get("cookie") ?? "";
  const match = header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${CART_COOKIE_NAME}=`));
  return match ? decodeURIComponent(match.slice(CART_COOKIE_NAME.length + 1)) : null;
}
