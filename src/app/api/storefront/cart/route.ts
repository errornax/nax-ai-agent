import { cookies } from "next/headers";
import { z } from "zod";
import {
  CART_COOKIE_NAME,
  addToCart,
  clearCart,
  getCart,
  getOrCreateCart,
  removeCartItem,
  updateCartItem,
} from "@/modules/storefront/cart";
import { CART_COOKIE_OPTIONS } from "@/modules/storefront/session";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";

export const dynamic = "force-dynamic";

const AddSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().min(1).max(20),
});

const UpdateSchema = z.object({
  cartItemId: z.string().min(1),
  quantity: z.number().int().min(0).max(20),
});

/**
 * The storefront uses the same double-submit CSRF defence as the admin
 * console. The CSRF cookie is issued on the first cart interaction.
 */
async function requireCsrf(request: Request): Promise<boolean> {
  return validateCsrfPair(request.headers.get(CSRF_HEADER_NAME), readCsrfCookie(request) ?? undefined);
}

export async function GET(request: Request) {
  const token = await readToken(request);
  const cart = token ? await getCart(token) : null;

  return Response.json({
    cart: cart
      ? {
          lines: cart.lines.map((line) => ({
            id: line.id,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            lineTotal: line.lineTotal,
            product: {
              id: line.product.id,
              title: line.product.title,
              slug: line.product.slug,
              imageUrl: line.product.imageUrl,
              inStock: line.product.inStock,
              currency: line.product.currency,
            },
          })),
          itemCount: cart.itemCount,
          subtotal: cart.subtotal,
          currency: cart.currency,
        }
      : null,
  });
}

export async function POST(request: Request) {
  if (!(await requireCsrf(request))) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = AddSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const { token } = await getOrCreateCart(await readToken(request));

  try {
    const cart = await addToCart(token, parsed.data.productId, parsed.data.quantity);
    await setCartCookie(token);

    return Response.json({
      itemCount: cart.itemCount,
      subtotal: cart.subtotal,
      currency: cart.currency,
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not update the cart." },
      { status: 400 },
    );
  }
}

export async function PATCH(request: Request) {
  if (!(await requireCsrf(request))) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = UpdateSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const token = await readToken(request);
  if (!token) return Response.json({ error: "Cart not found." }, { status: 404 });

  try {
    const cart = await updateCartItem(token, parsed.data.cartItemId, parsed.data.quantity);
    return Response.json({
      itemCount: cart.itemCount,
      subtotal: cart.subtotal,
      currency: cart.currency,
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not update the cart." },
      { status: 400 },
    );
  }
}

export async function DELETE(request: Request) {
  if (!(await requireCsrf(request))) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const token = await readToken(request);
  if (!token) return Response.json({ error: "Cart not found." }, { status: 404 });

  const url = new URL(request.url);
  const cartItemId = url.searchParams.get("cartItemId");

  try {
    if (cartItemId) {
      const cart = await removeCartItem(token, cartItemId);
      return Response.json({ itemCount: cart.itemCount, subtotal: cart.subtotal });
    }

    await clearCart(token);
    return Response.json({ itemCount: 0, subtotal: 0 });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not update the cart." },
      { status: 400 },
    );
  }
}

async function readToken(request: Request): Promise<string | null> {
  const header = request.headers.get("cookie") ?? "";
  const match = header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${CART_COOKIE_NAME}=`));
  return match ? decodeURIComponent(match.slice(CART_COOKIE_NAME.length + 1)) : null;
}

async function setCartCookie(token: string): Promise<void> {
  const store = await cookies();
  store.set(CART_COOKIE_NAME, token, CART_COOKIE_OPTIONS);
}
