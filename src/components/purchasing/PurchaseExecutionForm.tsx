"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";
import { useFormat } from "@/components/providers/useFormat";
import { useTranslation } from "@/components/providers/I18nProvider";

/**
 * Records the supplier's order reference after a purchase.
 *
 * This is the human-assisted path: an authorised person completes the
 * purchase through the supplier's own checkout, then records the reference
 * the supplier gave them. The reference is never invented — the field is
 * required, and it is stored against the purchase.
 */
export function PurchaseExecutionForm({ purchaseRequestId }: { purchaseRequestId: string }) {
  const router = useRouter();
  const { push } = useToast();
  const format = useFormat();
  const adminFetch = useAdminFetch();
  const t = useTranslation();

  const [open, setOpen] = useState(false);
  const [reference, setReference] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!reference.trim()) {
      push({ tone: "error", title: t("purchase.referenceRequired") });
      return;
    }

    setSubmitting(true);

    try {
      const response = await adminFetch("/api/purchases/execute", {
        method: "POST",
        body: JSON.stringify({ purchaseRequestId, externalReference: reference.trim() }),
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        push({
          tone: "error",
          title: t("purchase.recordFailed"),
          description: format.apiError(payload.error) ?? t("toast.tryAgain"),
        });
        setSubmitting(false);
        return;
      }

      push({ tone: "success", title: t("purchase.recorded") });
      setOpen(false);
      setReference("");
      router.refresh();
    } catch {
      push({ tone: "error", title: t("approval.offline") });
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) {
    return (
      <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(true)}>
        {t("purchase.recordReference")}
      </Button>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <Input
        value={reference}
        onChange={(event) => setReference(event.target.value)}
        placeholder={t("purchase.reference")}
        aria-label={t("purchase.reference")}
        className="min-w-48"
      />
      <div className="flex gap-1.5">
        <Button type="submit" variant="primary" size="sm" loading={submitting}>
          {t("action.save")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          {t("action.cancel")}
        </Button>
      </div>
    </form>
  );
}
