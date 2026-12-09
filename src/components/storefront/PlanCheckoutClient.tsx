"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { useFormat } from "@/components/providers/useFormat";
import { useTranslation } from "@/components/providers/I18nProvider";
import { useStorefrontFetch } from "./useStorefrontFetch";

export interface PlanCheckoutAccount {
  id: string;
  name: string;
}

export function PlanCheckoutClient({
  planId,
  planName,
  priceLabel,
  accounts,
}: {
  planId: string;
  planName: string;
  priceLabel: string;
  accounts: PlanCheckoutAccount[];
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
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const response = await storefrontFetch("/api/storefront/plans/checkout", {
        method: "POST",
        body: JSON.stringify({
          name,
          email,
          phone,
          planId,
          paymentMethodId: paymentMethodId || null,
          idempotencyKey,
        }),
      });
      const payload = (await response.json()) as { error?: string; reference?: string; accessCode?: string };
      if (!response.ok || !payload.reference || !payload.accessCode) {
        push({
          tone: "error",
          title: t("store.checkout.failed"),
          description: format.apiError(payload.error) ?? t("toast.checkDetails"),
        });
        setSubmitting(false);
        return;
      }
      router.push(
        `/storefront/confirmation?ref=${encodeURIComponent(payload.reference)}&code=${encodeURIComponent(payload.accessCode)}`,
      );
    } catch {
      push({ tone: "error", title: t("store.checkout.offlineTitle"), description: t("auth.offline") });
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="nx-panel mt-8 space-y-4 p-5" noValidate>
      <div>
        <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("sale.checkoutTitle")}</h2>
        <p className="mt-1 text-sm leading-relaxed text-[var(--nx-text-muted)]">{t("sale.checkoutBody")}</p>
      </div>
      <dl className="grid gap-3 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-[var(--nx-text-muted)]">{t("sale.plan")}</dt>
          <dd className="mt-1 text-sm font-medium text-[var(--nx-text)]">{planName}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--nx-text-muted)]">{t("sale.price")}</dt>
          <dd className="mt-1 text-sm font-semibold tabular-nums text-[var(--nx-text)]">{priceLabel}</dd>
        </div>
      </dl>
      <Input label={t("common.fullName")} value={name} onChange={(event) => setName(event.target.value)} required autoComplete="name" />
      <Input label={t("common.email")} type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" />
      <Input label={t("sale.phone")} value={phone} onChange={(event) => setPhone(event.target.value)} required autoComplete="tel" />
      {accounts.length > 0 ? (
        <Select
          label={t("sale.method")}
          value={paymentMethodId}
          onChange={(event) => setPaymentMethodId(event.target.value)}
          options={accounts.map((account) => ({ value: account.id, label: account.name }))}
        />
      ) : (
        <p className="rounded-[10px] border border-[var(--nx-warning-border)] bg-[var(--nx-warning-muted)] px-3 py-2 text-sm text-[var(--nx-warning)]">
          {t("sale.noMethod")}
        </p>
      )}
      <Button type="submit" disabled={submitting}>
        {t("sale.place")}
      </Button>
    </form>
  );
}
