"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useTranslation } from "@/components/providers/I18nProvider";

/** Customer list filter. Uses a plain form so it works without JavaScript. */
export function CustomerSearch() {
  const router = useRouter();
  const t = useTranslation();
  const [query, setQuery] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    router.push(`/customers?${params.toString()}`);
  }

  return (
    <form onSubmit={handleSubmit} className="flex gap-2">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("customers.search")}
        aria-label={t("customers.searchLabel")}
        className="max-w-sm"
      />
      <Button type="submit" variant="secondary">
        {t("common.search")}
      </Button>
    </form>
  );
}
