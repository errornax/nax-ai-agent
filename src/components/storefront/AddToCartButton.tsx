"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useFormat } from "@/components/providers/useFormat";
import { useTranslation } from "@/components/providers/I18nProvider";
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
  const t = useTranslation();
  const format = useFormat();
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
          title: t("store.cart.addFailed"),
          description: format.apiError(payload.error) ?? t("toast.tryAgain"),
        });
        setLoading(false);
        return;
      }

      push({
        tone: "success",
        title: t("store.product.added"),
        description: t("store.cart.addedCount", { count: payload.itemCount ?? quantity }),
        action: { label: t("store.cart.view"), onClick: () => router.push("/storefront/cart") },
      });

      router.refresh();
    } catch {
      push({
        tone: "error",
        title: t("store.cart.offline"),
        description: t("store.cart.offlineBody"),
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
          aria-label={t("common.decrease")}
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
          aria-label={t("common.increase")}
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
        {disabled ? t("common.outOfStock") : t("store.product.add")}
      </Button>
    </div>
  );
}
