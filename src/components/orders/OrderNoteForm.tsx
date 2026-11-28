"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";

/**
 * Adds an internal note to an order. Notes are staff-only and are never
 * included in any customer-facing response.
 */
export function OrderNoteForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const { push } = useToast();
  const adminFetch = useAdminFetch();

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
          title: "Could not add the note",
          description: payload.error ?? "Please try again.",
        });
        setSubmitting(false);
        return;
      }

      setNote("");
      router.refresh();
    } catch {
      push({ tone: "error", title: "Could not reach the server" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex gap-2">
      <Input
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="Add an internal note…"
        aria-label="Internal note"
      />
      <Button type="submit" variant="secondary" loading={submitting}>
        Add note
      </Button>
    </form>
  );
}
