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
 * Adds an internal note to an order. Notes are staff-only and are never
 * included in any customer-facing response.
 */
export function OrderNoteForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const { push } = useToast();
  const format = useFormat();
  const adminFetch = useAdminFetch();
  const t = useTranslation();

  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!note.trim()) return;

    setSubmitting(true);

    try {
      const response = await adminFetch(`/api/orders/${orderId}/notes`, {
        method: "POST",
        body: JSON.stringify({ note }),
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        push({
          tone: "error",
          title: t("orders.noteFailed"),
          description: format.apiError(payload.error) ?? t("toast.tryAgain"),
        });
        setSubmitting(false);
        return;
      }

      setNote("");
      router.refresh();
    } catch {
      push({ tone: "error", title: t("approval.offline") });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex gap-2">
      <Input
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder={t("orders.notePlaceholder")}
        aria-label={t("orders.noteLabel")}
      />
      <Button type="submit" variant="secondary" loading={submitting}>
        {t("orders.addNote")}
      </Button>
    </form>
  );
}
