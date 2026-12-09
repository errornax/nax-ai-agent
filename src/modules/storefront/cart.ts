/**
 * Shopping cart.
 *
 * Carts are stored server-side and identified by an opaque token held in a
 * cookie. Every mutation re-reads the catalogue price from the database, so
 * a tampered client can never set its own price.
 */

import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { moneyString, mulMoney, sumMoney, type MoneyLike } from "@/lib/money";
import { PUBLIC_PRODUCT_SELECT, type PublicProduct } from "./catalog";

export const CART_COOKIE_NAME = "nexus_cart";

/** Maximum quantity of a single item in a cart. */
export const MAX_ITEM_QUANTITY = 20;

/** Maximum distinct items in a cart. */
export const MAX_CART_ITEMS = 50;

export class CartError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CartError";
  }
}

export interface CartLine {
  id: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  product: PublicProduct;
}

export interface CartSummary {
  id: string;
  lines: CartLine[];
  itemCount: number;
  subtotal: string;
  currency: string;
}

/** Validate a quantity. Rejects zero, negatives, fractions and overflows. */
export function assertValidQuantity(quantity: number): number {
  if (!Number.isInteger(quantity)) {
    throw new CartError("Quantity must be a whole number.");
  }
  if (quantity < 1) {
    throw new CartError("Quantity must be at least 1.");
  }
  if (quantity > MAX_ITEM_QUANTITY) {
    throw new CartError(`Quantity must be at most ${MAX_ITEM_QUANTITY}.`);
  }
  return quantity;
}

/** Find or create the cart for a token. */
export async function getOrCreateCart(token?: string | null): Promise<{ id: string; token: string }> {
  if (token) {
    const existing = await prisma.cart.findUnique({ where: { token } });
    if (existing) return { id: existing.id, token: existing.token };
  }

  const newToken = randomUUID();
  const cart = await prisma.cart.create({ data: { token: newToken } });
  return { id: cart.id, token: cart.token };
}

/** Load a cart with its priced lines. */
export async function getCart(token: string): Promise<CartSummary | null> {
  const cart = await prisma.cart.findUnique({
    where: { token },
    include: {
      items: {
        include: { storefrontItem: { select: PUBLIC_PRODUCT_SELECT } },
        orderBy: { id: "asc" },
      },
    },
  });

  if (!cart) return null;

  const lines: CartLine[] = cart.items.map((item) => ({
    id: item.id,
    quantity: item.quantity,
    unitPrice: moneyString(item.storefrontItem.sellingPrice),
    lineTotal: mulMoney(item.storefrontItem.sellingPrice, item.quantity),
    product: {
      ...item.storefrontItem,
      sellingPrice: moneyString(item.storefrontItem.sellingPrice),
    },
  }));

  const subtotal = sumMoney(lines.map((line) => line.lineTotal));
  const currency = lines[0]?.product.currency ?? "SAR";

  return {
    id: cart.id,
    lines,
    itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    subtotal,
    currency,
  };
}

/**
 * Add a product to the cart, or increase its quantity.
 * Availability is validated against the live catalogue record.
 */
export async function addToCart(
  token: string,
  storefrontItemId: string,
  quantity: number,
): Promise<CartSummary> {
  assertValidQuantity(quantity);

  const product = await prisma.storefrontProduct.findFirst({
    where: { id: storefrontItemId, active: true },
    select: PUBLIC_PRODUCT_SELECT,
  });

  if (!product) {
    throw new CartError("This product is not available.");
  }

  if (!product.inStock) {
    throw new CartError("This product is currently out of stock.");
  }

  const cart = await prisma.cart.findUnique({
    where: { token },
    include: { items: true },
  });

  if (!cart) {
    throw new CartError("Cart not found.");
  }

  const existing = cart.items.find((item) => item.storefrontItemId === storefrontItemId);
  const nextQuantity = (existing?.quantity ?? 0) + quantity;

  assertValidQuantity(nextQuantity);

  if (!existing && cart.items.length >= MAX_CART_ITEMS) {
    throw new CartError(`A cart may contain at most ${MAX_CART_ITEMS} distinct products.`);
  }

  if (existing) {
    await prisma.cartItem.update({ where: { id: existing.id }, data: { quantity: nextQuantity } });
  } else {
    await prisma.cartItem.create({
      data: { cartId: cart.id, storefrontItemId, quantity },
    });
  }

  await prisma.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });

  const summary = await getCart(token);
  if (!summary) throw new CartError("Cart not found.");
  return summary;
}

/** Set the quantity of a line. A quantity of zero removes the line. */
export async function updateCartItem(
  token: string,
  cartItemId: string,
  quantity: number,
): Promise<CartSummary> {
  const cart = await prisma.cart.findUnique({ where: { token } });
  if (!cart) throw new CartError("Cart not found.");

  const item = await prisma.cartItem.findFirst({
    where: { id: cartItemId, cartId: cart.id },
  });

  if (!item) throw new CartError("This item is not in your cart.");

  if (quantity === 0) {
    await prisma.cartItem.delete({ where: { id: item.id } });
  } else {
    assertValidQuantity(quantity);
    await prisma.cartItem.update({ where: { id: item.id }, data: { quantity } });
  }

  await prisma.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });

  const summary = await getCart(token);
  if (!summary) throw new CartError("Cart not found.");
  return summary;
}

/** Remove a line entirely. */
export async function removeCartItem(token: string, cartItemId: string): Promise<CartSummary> {
  return updateCartItem(token, cartItemId, 0);
}

/** Empty the cart. */
export async function clearCart(token: string): Promise<void> {
  await prisma.cartItem.deleteMany({ where: { cart: { token } } });
}

/**
 * Validate the cart before checkout.
 * Returns the list of problems; an empty array means the cart is orderable.
 */
export async function validateCart(token: string): Promise<string[]> {
  const summary = await getCart(token);
  const problems: string[] = [];

  if (!summary || summary.lines.length === 0) {
    problems.push("Your cart is empty.");
    return problems;
  }

  for (const line of summary.lines) {
    if (!line.product.active) {
      problems.push(`"${line.product.title}" is no longer available.`);
      continue;
    }

    if (!line.product.inStock) {
      problems.push(`"${line.product.title}" is currently out of stock.`);
    }

    try {
      assertValidQuantity(line.quantity);
    } catch (error) {
      problems.push(
        error instanceof CartError ? error.message : `Invalid quantity for "${line.product.title}".`,
      );
    }
  }

  return problems;
}
