"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useFormat } from "@/components/providers/useFormat";
import { useTranslation } from "@/components/providers/I18nProvider";
import { useStorefrontFetch } from "./useStorefrontFetch";

export function ContactForm({
  initialMessage = "",
  manualReview = false,
}: {
  initialMessage?: string;
  manualReview?: boolean;
}) {
  const { push } = useToast();
  const t = useTranslation();
  const format = useFormat();
  const storefrontFetch = useStorefrontFetch();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [message, setMessage] = useState(initialMessage);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);

    try {
      const response = await storefrontFetch("/api/storefront/support", {
        method: "POST",
        body: JSON.stringify({ name, email, orderNumber, message }),
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        push({
          tone: "error",
          title: t("store.contact.failed"),
          description: format.apiError(payload.error) ?? t("toast.tryAgain"),
        });
        setSubmitting(false);
        return;
      }

      setSent(true);
      setName("");
      setEmail("");
      setOrderNumber("");
      setMessage("");
    } catch {
      push({
        tone: "error",
        title: t("store.contact.offline"),
        description: t("store.contact.offlineBody"),
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <div className="nx-panel px-6 py-14 text-center">
        <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-[var(--nx-success-muted)] text-[var(--nx-success)]">
          <svg width="20" height="20" viewBox="0 0 16 16" fill="none" aria-hidden>
            <path
              d="m3.5 8.5 3 3 6-6.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <p className="mt-4 text-sm font-medium text-[var(--nx-text)]">{t("store.contact.received")}</p>
        <p className="mx-auto mt-1.5 max-w-sm text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
          {t("store.contact.receivedBody")}
        </p>
        <Button variant="ghost" className="mt-5" onClick={() => setSent(false)}>
          {t("store.contact.another")}
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="nx-panel space-y-4 p-5" noValidate>
      <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("store.contact.sendTitle")}</h2>
      {manualReview && (
        <div className="rounded-[10px] border border-[var(--nx-border)] bg-[var(--nx-surface-inset)] px-3 py-3">
          <p className="text-sm font-medium text-[var(--nx-text)]">{t("store.contact.manualTitle")}</p>
          <p className="mt-1 text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
            {t("store.contact.manualBody")}
          </p>
        </div>
      )}

      <Input
        label={t("store.contact.name")}
        required
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder={t("store.contact.namePlaceholder")}
        autoComplete="name"
      />

      <Input
        type="email"
        label={t("store.contact.email")}
        required
        dir="ltr"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder="you@example.com"
        autoComplete="email"
      />

      <Input
        label={t("store.contact.order")}
        dir="ltr"
        value={orderNumber}
        onChange={(event) => setOrderNumber(event.target.value)}
        placeholder="NX-2026-000001"
        hint={t("store.contact.orderHint")}
      />

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="support-message"
          className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
        >
          {t("store.contact.message")}
        </label>
        <textarea
          id="support-message"
          rows={6}
          required
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder={t("store.contact.placeholder")}
          className="w-full rounded-[10px] border border-[var(--nx-border-strong)] bg-[var(--nx-surface-inset)] px-3 py-2 text-sm text-[var(--nx-text)] placeholder:text-[var(--nx-text-subtle)] transition-[border-color,box-shadow] focus:border-[var(--nx-accent)] focus:outline-none focus:shadow-[0_0_0_3px_var(--nx-ring)]"
        />
      </div>

      <Button type="submit" variant="primary" fullWidth loading={submitting}>
        {t("store.contact.send")}
      </Button>
    </form>
  );
}
