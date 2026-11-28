"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";

interface StatusOption {
  value: string;
  label: string;
}

/** Payment list filter: free-text search plus a status filter. */
export function PaymentFilters({ statuses }: { statuses: StatusOption[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (status) params.set("status", status);
    router.push(`/payments${params.toString() ? `?${params}` : ""}`);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap gap-2">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search by order, customer or reference…"
        aria-label="Search payments"
        className="max-w-sm"
      />
      <Select
        value={status}
        onChange={(event) => setStatus(event.target.value)}
        aria-label="Filter by status"
        options={[{ value: "", label: "All statuses" }, ...statuses]}
        className="max-w-56"
      />
      <Button type="submit" variant="secondary">
        Apply
      </Button>
    </form>
  );
}
