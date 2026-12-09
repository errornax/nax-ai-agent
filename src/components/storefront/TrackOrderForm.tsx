"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useTranslation } from "@/components/providers/I18nProvider";

export function TrackOrderForm({
  defaultReference,
  defaultCode,
  action = "/storefront/track",
}: {
  defaultReference: string;
  defaultCode: string;
  action?: string;
}) {
  const router = useRouter();
  const t = useTranslation();
  const [reference, setReference] = useState(defaultReference);
  const [code, setCode] = useState(defaultCode);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const params = new URLSearchParams();
    if (reference.trim()) params.set("ref", reference.trim());
    if (code.trim()) params.set("code", code.trim().toUpperCase());

    router.push(`${action}?${params.toString()}`);
  }

  return (
    <form onSubmit={handleSubmit} className="nx-panel space-y-4 p-5" noValidate>
      <Input
        label={t("common.orderNumber")}
        required
        dir="ltr"
        value={reference}
        onChange={(event) => setReference(event.target.value)}
        placeholder="NX-2026-000001"
      />

      <Input
        label={t("common.trackingReference")}
        required
        dir="ltr"
        value={code}
        onChange={(event) => setCode(event.target.value)}
        placeholder="ABCD-1234"
        hint={t("store.track.subtitle")}
      />

      <Button type="submit" variant="primary" fullWidth>
        {t("store.track.submit")}
      </Button>
    </form>
  );
}
