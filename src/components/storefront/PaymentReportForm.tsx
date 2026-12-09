"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from "@/modules/auth/cookie-names";
import { ensureBrowserCsrf, readBrowserCookie } from "@/modules/auth/double-submit";
import { useFormat } from "@/components/providers/useFormat";
import { useTranslation } from "@/components/providers/I18nProvider";

interface PaymentReportFormProps {
  orderId: string;
  amount: string;
  currency: string;
  accessCode?: string;
  lockedProvider?: "bank_transfer" | "al_rajhi" | "urpay";
  onSubmitted?: () => void;
}

/**
 * The customer's payment report form.
 *
 * The customer tells us they have made a transfer and, optionally, attaches
 * the transfer receipt. This does NOT mark the order as paid — the payment
 * stays unverified until it is matched against a real bank transaction.
 *
 * The form states that plainly, so the customer is not misled into thinking
 * a screenshot settles the order.
 */
export function PaymentReportForm({
  orderId,
  amount,
  currency,
  accessCode,
  lockedProvider,
  onSubmitted,
}: PaymentReportFormProps) {
  const { apiError, money } = useFormat();
  const t = useTranslation();
  const providerOptions = [
    { value: "al_rajhi", label: t("store.pay.bank") },
    { value: "urpay", label: t("store.pay.urpayShort") },
  ];
  const [provider, setProvider] = useState<string>(lockedProvider ?? "al_rajhi");
  const [transferReference, setTransferReference] = useState("");
  const [transferDate, setTransferDate] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<
    { ok: true; message: string } | { ok: false; message: string }
  | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setResult(null);

    try {
      const form = new FormData();
      form.set("orderId", orderId);
      form.set("provider", provider);
      form.set("amount", String(amount));
      form.set("transferReference", transferReference);
      if (transferDate) form.set("transferDate", transferDate);
      if (!accessCode) {
        setResult({ ok: false, message: t("store.pay.needsCode") });
        setSubmitting(false);
        return;
      }
      form.set("accessCode", accessCode);
      if (receipt) form.set("receipt", receipt);

      let token = readBrowserCookie(CSRF_COOKIE_NAME);
      if (!token) {
        await ensureBrowserCsrf(CSRF_COOKIE_NAME, "/api/storefront/csrf");
        token = readBrowserCookie(CSRF_COOKIE_NAME);
      }

      const response = await fetch("/api/storefront/payments", {
        method: "POST",
        credentials: "same-origin",
        headers: token ? { [CSRF_HEADER_NAME]: token } : undefined,
        body: form,
      });

      const payload = (await response.json()) as { error?: string; receiptError?: string };

      if (!response.ok) {
        setResult({
          ok: false,
          message: apiError(payload.error) ?? t("store.pay.recordFailed"),
        });
        return;
      }

      setResult({
        ok: true,
        message: payload.receiptError
          ? t("store.pay.recordedReceipt", {
              error: apiError(payload.receiptError) ?? payload.receiptError,
            })
          : t("store.pay.recorded"),
      });

      setTransferReference("");
      setReceipt(null);
      onSubmitted?.();
    } catch {
      setResult({ ok: false, message: t("store.pay.offline") });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="nx-panel mt-4 overflow-hidden">
      <div className="border-b border-[var(--nx-border)] px-5 py-3">
        <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("store.pay.haveYouPaid")}</h2>
        <p className="mt-0.5 text-xs text-[var(--nx-text-muted)]">{t("store.pay.haveYouPaidBody")}</p>
      </div>

      <form onSubmit={submit} className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          {lockedProvider ? null : (
          <div>
            <label
              htmlFor="pay-provider"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              {t("store.pay.youPaidThrough")}
            </label>
            <Select
              id="pay-provider"
              value={provider}
              onChange={(event) => setProvider(event.target.value)}
              options={providerOptions}
              className="mt-1.5"
            />
          </div>
          )}

          <div>
            <label
              htmlFor="pay-amount"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              {t("store.pay.amountSent")}
            </label>
            <Input
              id="pay-amount"
              type="text"
              value={money(amount, currency)}
              readOnly
              className="mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="pay-reference"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              {t("store.pay.transferReference")}
            </label>
            <Input
              id="pay-reference"
              type="text"
              required
              dir="ltr"
              maxLength={120}
              value={transferReference}
              onChange={(event) => setTransferReference(event.target.value)}
              placeholder={t("store.pay.referencePlaceholder")}
              className="mt-1.5"
            />
            <p className="mt-1 text-[0.6875rem] text-[var(--nx-text-subtle)]">
              {t("store.pay.referenceHint")}
            </p>
          </div>

          <div>
            <label
              htmlFor="pay-date"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              {t("store.pay.transferDate")}
            </label>
            <Input
              id="pay-date"
              type="date"
              value={transferDate}
              onChange={(event) => setTransferDate(event.target.value)}
              className="mt-1.5"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="pay-receipt"
            className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
          >
            {t("store.pay.receipt")}
          </label>
          <input
            id="pay-receipt"
            type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf"
            onChange={(event) => setReceipt(event.target.files?.[0] ?? null)}
            className="mt-1.5 block w-full text-[0.8125rem] text-[var(--nx-text-secondary)] file:me-3 file:rounded-[7px] file:border-0 file:bg-[var(--nx-surface-raised)] file:px-3 file:py-1.5 file:text-[0.8125rem] file:text-[var(--nx-text)]"
          />
          <p className="mt-1 text-[0.6875rem] text-[var(--nx-text-subtle)]">
            {t("store.pay.receiptHint")}
          </p>
        </div>

        <div className="flex items-center justify-between gap-3">
          <p className="text-[0.6875rem] leading-relaxed text-[var(--nx-text-subtle)]">
            {t("store.pay.reportDoesNotConfirm")}
          </p>
          <Button type="submit" variant="primary" loading={submitting}>
            {t("store.pay.reportButton")}
          </Button>
        </div>

        {result && (
          <div
            className={`rounded-[9px] border px-3.5 py-3 text-[0.8125rem] leading-relaxed ${
              result.ok
                ? "border-[var(--nx-success-border)] bg-[var(--nx-success-muted)] text-[var(--nx-success)]"
                : "border-[var(--nx-error-border)] bg-[var(--nx-error-muted)] text-[var(--nx-error)]"
            }`}
          >
            {result.message}
          </div>
        )}
      </form>
    </section>
  );
}
