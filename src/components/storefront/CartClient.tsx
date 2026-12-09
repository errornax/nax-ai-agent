"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useFormat } from "@/components/providers/useFormat";
import { useTranslation } from "@/components/providers/I18nProvider";
import { useStorefrontFetch } from "./useStorefrontFetch";

export interface CartLineView {
  id: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  currency: string;
  title: string;
  slug: string;
  imageUrl: string | null;
  available: boolean;
  deliveryInstructions: string | null;
}

export function CartClient({
  lines,
  subtotal,
  currency,
}: {
  lines: CartLineView[];
  subtotal: string;
  currency: string;
}) {
  const router = useRouter();
  const { push } = useToast();
  const format = useFormat();
  const t = useTranslation();
  const storefrontFetch = useStorefrontFetch();
  const [busyId, setBusyId] = useState<string | null>(null);

  async function setQuantity(cartItemId: string, quantity: number) {
    setBusyId(cartItemId);

    try {
      const response = await storefrontFetch("/api/storefront/cart", {
        method: "PATCH",
        body: JSON.stringify({ cartItemId, quantity }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        push({
          tone: "error",
          title: t("store.cart.updateFailed"),
          description: format.apiError(payload.error) ?? t("toast.tryAgain"),
        });
        return;
      }

      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function removeItem(cartItemId: string) {
    setBusyId(cartItemId);

    try {
      const response = await storefrontFetch(
        `/api/storefront/cart?cartItemId=${encodeURIComponent(cartItemId)}`,
        { method: "DELETE" },
      );

      if (!response.ok) {
        push({ tone: "error", title: t("toast.removed") });
        return;
      }

      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  const hasUnavailable = lines.some((line) => !line.available);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      {/* Lines */}
      <ul className="nx-panel divide-y divide-[var(--nx-border-subtle)] overflow-hidden">
        {lines.map((line) => (
          <li key={line.id} className="flex gap-4 p-4">
            <Link
              href={`/storefront/products/${line.slug}`}
              className="grid h-20 w-24 shrink-0 place-items-center overflow-hidden rounded-[9px] bg-[var(--nx-surface-inset)] text-[var(--nx-text-subtle)]"
            >
              {line.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={line.imageUrl} alt={line.title} className="h-full w-full object-cover" />
              ) : (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <rect x="3" y="4.5" width="18" height="15" rx="2" stroke="currentColor" strokeWidth="1.3" />
                </svg>
              )}
            </Link>

            <div className="min-w-0 flex-1">
              <Link
                href={`/storefront/products/${line.slug}`}
                className="text-sm font-medium text-[var(--nx-text)] transition hover:text-[var(--nx-accent)]"
              >
                {line.title}
              </Link>

              {!line.available && (
                <p className="mt-1 text-xs text-[var(--nx-error)]">
                  This product is no longer available in stock. Please remove it to continue.
                </p>
              )}

              {line.deliveryInstructions && (
                <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--nx-text-muted)]">
                  {line.deliveryInstructions}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-3">
                <div className="flex h-8 items-center rounded-[8px] border border-[var(--nx-border-strong)] bg-[var(--nx-surface-inset)]">
                  <button
                    type="button"
                    onClick={() => setQuantity(line.id, line.quantity - 1)}
                    disabled={busyId === line.id}
                    aria-label={t("common.decrease")}
                    className="grid h-full w-8 place-items-center text-[var(--nx-text-muted)] transition hover:text-[var(--nx-text)] disabled:opacity-40"
                  >
                    −
                  </button>
                  <span className="w-8 text-center text-xs tabular-nums text-[var(--nx-text)]">
                    {line.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity(line.id, line.quantity + 1)}
                    disabled={busyId === line.id || line.quantity >= 20}
                    aria-label={t("common.increase")}
                    className="grid h-full w-8 place-items-center text-[var(--nx-text-muted)] transition hover:text-[var(--nx-text)] disabled:opacity-40"
                  >
                    +
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => removeItem(line.id)}
                  disabled={busyId === line.id}
                  className="text-xs text-[var(--nx-text-muted)] underline-offset-2 transition hover:text-[var(--nx-error)] hover:underline disabled:opacity-40"
                >
                  {t("common.remove")}
                </button>
              </div>
            </div>

            <p className="shrink-0 text-sm tabular-nums text-[var(--nx-text)]">
              {format.money(line.lineTotal, line.currency)}
            </p>
          </li>
        ))}
      </ul>

      {/* Summary */}
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="nx-panel p-5">
          <p className="nx-eyebrow">{t("store.cart.summary")}</p>

          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-[var(--nx-text-muted)]">{t("common.subtotal")}</dt>
              <dd className="tabular-nums text-[var(--nx-text)]">
                {format.money(subtotal, currency)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[var(--nx-text-muted)]">{t("common.delivery")}</dt>
              <dd className="text-[var(--nx-text-muted)]">{t("common.digitalDelivery")}</dd>
            </div>
          </dl>

          <div className="mt-4 flex items-center justify-between border-t border-[var(--nx-border)] pt-4">
            <span className="text-sm font-medium text-[var(--nx-text)]">{t("common.total")}</span>
            <span className="text-lg font-semibold tabular-nums text-[var(--nx-text)]">
              {format.money(subtotal, currency)}
            </span>
          </div>

          {hasUnavailable ? (
            <p className="mt-4 rounded-[9px] border border-[var(--nx-error-border)] bg-[var(--nx-error-muted)] px-3 py-2 text-xs text-[var(--nx-error)]">
              {t("store.cart.unavailable")}
            </p>
          ) : (
            <Link href="/storefront/checkout" className="mt-5 block">
              <Button variant="primary" size="lg" fullWidth>
                {t("store.cart.checkout")}
              </Button>
            </Link>
          )}

          <p className="mt-3 text-[0.6875rem] leading-relaxed text-[var(--nx-text-subtle)]">
            {t("store.checkout.disclaimer")}
          </p>
        </div>
      </aside>
    </div>
  );
}
