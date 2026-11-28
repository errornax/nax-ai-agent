/**
 * Cart session helpers.
 *
 * The cart token lives in a cookie. It is an opaque UUID with no meaning
 * outside the database, so it carries no information about the customer.
 */

import { cookies } from "next/headers";
import { CART_COOKIE_NAME } from "./cart";

export const CART_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 30,
};

/** Read the cart token from the request cookie, if any. */
export async function getCartToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(CART_COOKIE_NAME)?.value ?? null;
}

/** The number of items currently in the cart, for the header badge. */
export async function getCartItemCount(): Promise<number> {
  const token = await getCartToken();
  if (!token) return 0;

  const { prisma } = await import("@/lib/prisma");
  const cart = await prisma.cart.findUnique({
    where: { token },
    include: { items: { select: { quantity: true } } },
  });

  if (!cart) return 0;
  return cart.items.reduce((sum, item) => sum + item.quantity, 0);
}
