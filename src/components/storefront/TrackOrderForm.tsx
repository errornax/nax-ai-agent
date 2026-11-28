"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export function TrackOrderForm({
  defaultReference,
  defaultCode,
}: {
  defaultReference: string;
  defaultCode: string;
}) {
  const router = useRouter();
  const [reference, setReference] = useState(defaultReference);
  const [code, setCode] = useState(defaultCode);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const params = new URLSearchParams();
    if (reference.trim()) params.set("ref", reference.trim());
    if (code.trim()) params.set("code", code.trim().toUpperCase());

    router.push(`/storefront/track?${params.toString()}`);
  }

  return (
    <form onSubmit={handleSubmit} className="nx-panel space-y-4 p-5" noValidate>
      <Input
        label="Order number"
        required
        dir="ltr"
        value={reference}
        onChange={(event) => setReference(event.target.value)}
        placeholder="NX-2026-000001"
      />

      <Input
        label="Tracking reference"
        required
        dir="ltr"
        value={code}
        onChange={(event) => setCode(event.target.value)}
        placeholder="ABCD-1234"
        hint="Shown on your order confirmation."
      />

      <Button type="submit" variant="primary" fullWidth>
        Find my order
      </Button>
    </form>
  );
}
