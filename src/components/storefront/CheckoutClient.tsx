"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { useFormat } from "@/components/providers/useFormat";
import { useTranslation } from "@/components/providers/I18nProvider";
import { useStorefrontFetch } from "./useStorefrontFetch";

export interface CheckoutLine {
  id: string;
  title: string;
  quantity: number;
  lineTotal: string;
}

export interface CheckoutAccount {
  id: string;
  name: string;
}

export function CheckoutClient({
  lines,
  subtotal,
  currency,
  unavailableTitles,
  instructionsAvailable,
  accounts,
}: {
  lines: CheckoutLine[];
  subtotal: string;
  currency: string;
  unavailableTitles: string[];
  instructionsAvailable: boolean;
  accounts: CheckoutAccount[];
}) {
  const router = useRouter();
  const { push } = useToast();
  const format = useFormat();
  const t = useTranslation();
  const storefrontFetch = useStorefrontFetch();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [paymentMethodId, setPaymentMethodId] = useState(accounts[0]?.id ?? "");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const blocked = unavailableTitles.length > 0;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});

    if (blocked) {
      push({
        tone: "error",
        title: t("store.checkout.unavailableTitle"),
        description: `Please remove: ${unavailableTitles.join(", ")}.`,
      });
      return;
    }

    setSubmitting(true);

    try {
      const response = await storefrontFetch("/api/storefront/checkout", {
        method: "POST",
        body: JSON.stringify({ name, email, phone, paymentMethodId, notes }),
      });

      const payload = (await response.json()) as {
        error?: string;
        reference?: string;
        accessCode?: string;
        fieldErrors?: Record<string, string>;
      };

      if (!response.ok) {
        if (payload.fieldErrors) {
          setFieldErrors(payload.fieldErrors);
        } else {
          push({
            tone: "error",
            title: t("store.checkout.failed"),
            description: format.apiError(payload.error) ?? t("toast.checkDetails"),
          });
        }
        setSubmitting(false);
        return;
      }

      router.push(
        `/storefront/confirmation?ref=${encodeURIComponent(payload.reference ?? "")}&code=${encodeURIComponent(payload.accessCode ?? "")}`,
      );
    } catch {
      push({
        tone: "error",
        title: t("store.checkout.offlineTitle"),
        description: t("auth.offline"),
      });
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_19rem]">
      <form onSubmit={handleSubmit} className="nx-panel p-5" noValidate>
        <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("store.checkout.details")}</h2>

        <div className="mt-4 space-y-4">
          <Input
            label={t("common.fullName")}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={fieldErrors.name}
            placeholder={t("store.checkout.namePlaceholder")}
            autoComplete="name"
          />

          <Input
            type="email"
            label={t("common.email")}
            required
            dir="ltr"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={fieldErrors.email}
            placeholder="you@example.com"
            autoComplete="email"
            hint={t("store.checkout.emailHint")}
          />

          <Input
            type="tel"
            label={t("common.phoneOptional")}
            dir="ltr"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            error={fieldErrors.phone}
            placeholder="+966 5X XXX XXXX"
            autoComplete="tel"
          />

          {accounts.length > 0 ? (
            <Select
              label={t("common.paymentMethod")}
              required
              value={paymentMethodId}
              onChange={(event) => setPaymentMethodId(event.target.value)}
              options={accounts.map((account) => ({ value: account.id, label: account.name }))}
              error={fieldErrors.paymentMethodId}
              hint={t("store.checkout.methodHint")}
            />
          ) : (
            <p className="rounded-[10px] border border-[var(--nx-warning-border)] bg-[var(--nx-warning-muted)] px-3 py-2 text-sm text-[var(--nx-warning)]">
              {t("sale.noMethod")}
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="checkout-notes"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              Notes (optional)
            </label>
            <textarea
              id="checkout-notes"
              rows={3}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder={t("store.checkout.notePlaceholder")}
              className="w-full rounded-[10px] border border-[var(--nx-border-strong)] bg-[var(--nx-surface-inset)] px-3 py-2 text-sm text-[var(--nx-text)] placeholder:text-[var(--nx-text-subtle)] transition-[border-color,box-shadow] focus:border-[var(--nx-accent)] focus:outline-none focus:shadow-[0_0_0_3px_var(--nx-ring)]"
            />
          </div>

          {blocked && (
            <div className="rounded-[10px] border border-[var(--nx-error-border)] bg-[var(--nx-error-muted)] px-3.5 py-2.5 text-xs text-[var(--nx-error)]">
              Some products in your cart are no longer available. Please remove them from the cart
              before checking out.
            </div>
          )}

          {!instructionsAvailable && (
            <div className="rounded-[10px] border border-[var(--nx-warning-border)] bg-[var(--nx-warning-muted)] px-3.5 py-2.5 text-xs text-[var(--nx-warning)]">
              {t("store.checkout.pendingInstructions")}
            </div>
          )}

          <Button type="submit" variant="primary" size="lg" fullWidth loading={submitting} disabled={blocked}>
            {t("store.checkout.place")} — {format.money(subtotal, currency)}
          </Button>

          <p className="text-center text-[0.6875rem] leading-relaxed text-[var(--nx-text-subtle)]">
            {t("store.checkout.disclaimer")}
          </p>
        </div>
      </form>

      {/* Summary */}
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="nx-panel p-5">
          <p className="nx-eyebrow">{t("store.checkout.yourOrder")}</p>

          <ul className="mt-3 space-y-2.5 text-sm">
            {lines.map((line) => (
              <li key={line.id} className="flex justify-between gap-3">
                <span className="min-w-0 text-[var(--nx-text-secondary)]">
                  {line.title}
                  <span className="ms-1.5 text-xs text-[var(--nx-text-subtle)]">
                    × {line.quantity}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums text-[var(--nx-text)]">
                  {format.money(line.lineTotal, currency)}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex items-center justify-between border-t border-[var(--nx-border)] pt-4">
            <span className="text-sm font-medium text-[var(--nx-text)]">{t("common.total")}</span>
            <span className="text-lg font-semibold tabular-nums text-[var(--nx-text)]">
              {format.money(subtotal, currency)}
            </span>
          </div>

          <Link
            href="/storefront/cart"
            className="mt-4 inline-block text-xs text-[var(--nx-text-muted)] underline-offset-2 transition hover:text-[var(--nx-text)] hover:underline"
          >
            ← Back to cart
          </Link>
        </div>
      </aside>
    </div>
  );
}
