"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useTranslation } from "@/components/providers/I18nProvider";

interface StatusOption {
  value: string;
  label: string;
}

/**
 * Order list filter: free-text search plus a workflow-stage filter.
 * Uses a plain form so it works without client-side JavaScript.
 */
export function OrderFilters({ statuses }: { statuses: StatusOption[] }) {
  const router = useRouter();
  const t = useTranslation();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (status) params.set("status", status);
    router.push(`/orders${params.toString() ? `?${params}` : ""}`);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap gap-2">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("orders.search")}
        aria-label={t("orders.searchLabel")}
        className="max-w-sm"
      />
      <Select
        value={status}
        onChange={(event) => setStatus(event.target.value)}
        aria-label={t("orders.filterStage")}
        options={[{ value: "", label: t("filters.allStages") }, ...statuses]}
        className="max-w-56"
      />
      <Button type="submit" variant="secondary">
        Apply
      </Button>
    </form>
  );
}
