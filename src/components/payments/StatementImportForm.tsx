"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";

/**
 * Uploads a bank statement for reconciliation.
 *
 * The file is sent to the server, which parses it and rejects a file it has
 * already imported. The browser never parses bank data itself.
 */
export function StatementImportForm() {
  const router = useRouter();
  const { push } = useToast();
  const adminFetch = useAdminFetch();
  const inputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!file) {
      push({ tone: "error", title: "Choose a statement file first" });
      return;
    }

    setSubmitting(true);

    try {
      const form = new FormData();
      form.append("file", file);

      const response = await adminFetch("/api/payments/statements/import", {
        method: "POST",
        body: form,
      });

      const payload = (await response.json()) as {
        error?: string;
        imported?: number;
        duplicates?: number;
        errors?: Array<{ row: number; reason: string }>;
      };

      if (!response.ok) {
        push({
          tone: "error",
          title: "The statement could not be imported",
          description: payload.error ?? "Please try again.",
        });
        setSubmitting(false);
        return;
      }

      push({
        tone: "success",
        title: "Statement imported",
        description: `${payload.imported ?? 0} transaction(s) imported, ${
          payload.duplicates ?? 0
        } duplicate(s) detected.`,
      });

      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      router.refresh();
    } catch {
      push({ tone: "error", title: "Could not reach the server" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept=".csv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        aria-label="Statement file"
        className="block w-full text-xs text-[var(--nx-text-secondary)] file:me-3 file:rounded-[9px] file:border-0 file:bg-[var(--nx-surface-inset)] file:px-3 file:py-2 file:text-xs file:font-medium file:text-[var(--nx-text)]"
      />

      <Button type="submit" variant="primary" loading={submitting} className="w-full">
        Import statement
      </Button>
    </form>
  );
}
