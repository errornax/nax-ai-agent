"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";

const PROVIDER_OPTIONS = [
  { value: "al_rajhi", label: "Al Rajhi Bank" },
  { value: "urpay", label: "urpay" },
];

interface PaymentReportFormProps {
  orderId: string;
  amount: number;
  currency: string;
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
  onSubmitted,
}: PaymentReportFormProps) {
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [provider, setProvider] = useState("al_rajhi");
  const [transferReference, setTransferReference] = useState("");
  const [transferDate, setTransferDate] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<
    { ok: true; message: string } | { ok: false; message: string }
  | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadToken() {
      try {
        const response = await fetch("/api/storefront/csrf", { credentials: "same-origin" });
        const payload = (await response.json()) as { token?: string };
        if (!cancelled && payload.token) setCsrfToken(payload.token);
      } catch {
        // The form will report the failure when it is submitted.
      }
    }

    void loadToken();

    return () => {
      cancelled = true;
    };
  }, []);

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
      if (receipt) form.set("receipt", receipt);

      const response = await fetch("/api/storefront/payments", {
        method: "POST",
        credentials: "same-origin",
        headers: csrfToken ? { "x-nexus-csrf": csrfToken } : undefined,
        body: form,
      });

      const payload = (await response.json()) as { error?: string; receiptError?: string };

      if (!response.ok) {
        setResult({
          ok: false,
          message: payload.error ?? "We could not record your transfer report.",
        });
        return;
      }

      setResult({
        ok: true,
        message: payload.receiptError
          ? `Your transfer report was recorded, but the receipt could not be uploaded: ${payload.receiptError}`
          : "Your transfer report was received. We will verify it against our bank records and email you once it is confirmed.",
      });

      setTransferReference("");
      setReceipt(null);
      onSubmitted?.();
    } catch {
      setResult({ ok: false, message: "We could not reach the server. Please try again." });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="nx-panel mt-4 overflow-hidden">
      <div className="border-b border-[var(--nx-border)] px-5 py-3">
        <h2 className="text-sm font-semibold text-[var(--nx-text)]">
          Have you paid? Tell us
        </h2>
        <p className="mt-0.5 text-xs text-[var(--nx-text-muted)]">
          Report your transfer so we can match it. Your order is confirmed only once the payment
          is verified against our bank records.
        </p>
      </div>

      <form onSubmit={submit} className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="pay-provider"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              You paid through
            </label>
            <Select
              id="pay-provider"
              value={provider}
              onChange={(event) => setProvider(event.target.value)}
              options={PROVIDER_OPTIONS}
              className="mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="pay-amount"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              Amount you sent
            </label>
            <Input
              id="pay-amount"
              type="text"
              value={`${amount.toFixed(2)} ${currency}`}
              readOnly
              className="mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="pay-reference"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              Transfer reference
            </label>
            <Input
              id="pay-reference"
              type="text"
              required
              maxLength={120}
              value={transferReference}
              onChange={(event) => setTransferReference(event.target.value)}
              placeholder="The reference from your bank statement"
              className="mt-1.5"
            />
            <p className="mt-1 text-[0.6875rem] text-[var(--nx-text-subtle)]">
              This is how we match your payment. It is not optional.
            </p>
          </div>

          <div>
            <label
              htmlFor="pay-date"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              Transfer date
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
            Transfer receipt (optional)
          </label>
          <input
            id="pay-receipt"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(event) => setReceipt(event.target.files?.[0] ?? null)}
            className="mt-1.5 block w-full text-[0.8125rem] text-[var(--nx-text-secondary)] file:me-3 file:rounded-[7px] file:border-0 file:bg-[var(--nx-surface-raised)] file:px-3 file:py-1.5 file:text-[0.8125rem] file:text-[var(--nx-text)]"
          />
          <p className="mt-1 text-[0.6875rem] text-[var(--nx-text-subtle)]">
            PNG, JPEG or WebP, up to 5 MB. The receipt supports your claim; it does not verify it
            on its own.
          </p>
        </div>

        <div className="flex items-center justify-between gap-3">
          <p className="text-[0.6875rem] leading-relaxed text-[var(--nx-text-subtle)]">
            Reporting a transfer does not confirm your payment.
          </p>
          <Button type="submit" variant="primary" loading={submitting}>
            Report my transfer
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
