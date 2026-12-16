"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { useTranslation } from "@/components/providers/I18nProvider";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

/**
 * Search is kept separate from the high-level queue tabs to keep the list simple.
 * Uses a plain form so it works without client-side JavaScript.
 */
export function OrderFilters({ initialQuery, bucket }: { initialQuery: string; bucket: string }) {
  const router = useRouter();
  const t = useTranslation();
  const [query, setQuery] = useState(initialQuery);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (bucket !== "all") params.set("queue", bucket);
    if (query.trim()) params.set("q", query.trim());
    router.push(`/orders${params.toString() ? `?${params}` : ""}`);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap gap-2 sm:flex-nowrap">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("orders.search")}
        aria-label={t("orders.searchLabel")}
        className="w-full sm:max-w-md"
      />
      <Button type="submit" variant="secondary">
        {t("action.search")}
      </Button>
    </form>
  );
}
