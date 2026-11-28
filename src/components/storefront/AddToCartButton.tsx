"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useStorefrontFetch } from "./useStorefrontFetch";

export interface AddToCartButtonProps {
  productId: string;
  disabled?: boolean;
  maxQuantity?: number;
}

/**
 * Adds a product to the cart via the cart API and refreshes the page so the
 * header badge reflects the new count.
 */
export function AddToCartButton({
  productId,
  disabled = false,
  maxQuantity = 20,
}: AddToCartButtonProps) {
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const { push } = useToast();
  const storefrontFetch = useStorefrontFetch();

  async function handleAdd() {
    setLoading(true);

    try {
      const response = await storefrontFetch("/api/storefront/cart", {
        method: "POST",
        body: JSON.stringify({ productId, quantity }),
      });

      const payload = (await response.json()) as { error?: string; itemCount?: number };

      if (!response.ok) {
        push({
          tone: "error",
          title: "Could not add to cart",
          description: payload.error ?? "Please try again.",
        });
        setLoading(false);
        return;
      }

      push({
        tone: "success",
        title: "Added to cart",
        description: `${payload.itemCount ?? quantity} item(s) in your cart.`,
        action: { label: "View cart", onClick: () => router.push("/storefront/cart") },
      });

      router.refresh();
    } catch {
      push({
        tone: "error",
        title: "Could not reach the server",
        description: "Check your connection and try again.",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex h-11 items-center rounded-[10px] border border-[var(--nx-border-strong)] bg-[var(--nx-surface-inset)]">
        <button
          type="button"
          onClick={() => setQuantity((value) => Math.max(1, value - 1))}
          disabled={quantity <= 1 || disabled}
          aria-label="Decrease quantity"
          className="grid h-full w-10 place-items-center text-[var(--nx-text-muted)] transition hover:text-[var(--nx-text)] disabled:opacity-40"
        >
          −
        </button>
        <span className="w-9 text-center text-sm tabular-nums text-[var(--nx-text)]">
          {quantity}
        </span>
        <button
          type="button"
          onClick={() => setQuantity((value) => Math.min(maxQuantity, value + 1))}
          disabled={quantity >= maxQuantity || disabled}
          aria-label="Increase quantity"
          className="grid h-full w-10 place-items-center text-[var(--nx-text-muted)] transition hover:text-[var(--nx-text)] disabled:opacity-40"
        >
          +
        </button>
      </div>

      <Button
        variant="primary"
        size="lg"
        onClick={handleAdd}
        loading={loading}
        disabled={disabled}
      >
        {disabled ? "Out of stock" : "Add to cart"}
      </Button>
    </div>
  );
}
