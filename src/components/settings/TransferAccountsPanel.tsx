"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAdminFetch } from "@/components/providers/useAdminFetch";
import { useTranslation } from "@/components/providers/I18nProvider";

export interface TransferAccountRow {
  id: string;
  name: string;
  accountHolder: string;
  bankName: string;
  iban: string;
  instructions: string | null;
  active: boolean;
}

export function TransferAccountsPanel({ accounts }: { accounts: TransferAccountRow[] }) {
  const t = useTranslation();
  const adminFetch = useAdminFetch();
  const router = useRouter();
  const [name, setName] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [bankName, setBankName] = useState("");
  const [iban, setIban] = useState("");
  const [instructions, setInstructions] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function createAccount(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const response = await adminFetch("/api/settings/transfer-accounts", {
      method: "POST",
      body: JSON.stringify({ name, accountHolder, bankName, iban, instructions, active: true }),
    });
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(payload?.error ?? t("toast.checkDetails"));
      return;
    }
    setName("");
    setAccountHolder("");
    setBankName("");
    setIban("");
    setInstructions("");
    router.refresh();
  }

  async function setActive(account: TransferAccountRow, active: boolean) {
    await adminFetch(`/api/settings/transfer-accounts/${account.id}`, {
      method: "PATCH",
      body: JSON.stringify({ ...account, instructions: account.instructions ?? "", active }),
    });
    router.refresh();
  }

  return (
    <section className="nx-panel mt-4 p-5">
      <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("sale.admin.accounts")}</h2>
      <p className="mt-1 text-sm text-[var(--nx-text-muted)]">{t("sale.admin.accountsBody")}</p>
      <ul className="mt-4 divide-y divide-[var(--nx-border-subtle)]">
        {accounts.map((account) => (
          <li key={account.id} className="flex items-center justify-between gap-3 py-3">
            <div>
              <p className="text-sm font-medium text-[var(--nx-text)]">{account.name}</p>
              <p className="text-xs text-[var(--nx-text-muted)]">
                {account.bankName} · {account.accountHolder}
              </p>
            </div>
            <Button type="button" variant="secondary" onClick={() => setActive(account, !account.active)}>
              {account.active ? "Disable" : "Enable"}
            </Button>
          </li>
        ))}
      </ul>
      <form onSubmit={createAccount} className="mt-4 grid gap-3 sm:grid-cols-2">
        <Input label={t("common.name")} value={name} onChange={(event) => setName(event.target.value)} required />
        <Input label={t("common.name")} value={accountHolder} onChange={(event) => setAccountHolder(event.target.value)} required />
        <Input label={t("sale.method")} value={bankName} onChange={(event) => setBankName(event.target.value)} required />
        <Input label="IBAN" value={iban} onChange={(event) => setIban(event.target.value)} required />
        <Input label={t("sale.admin.steps")} value={instructions} onChange={(event) => setInstructions(event.target.value)} />
        {error ? <p className="text-sm text-[var(--nx-warning)] sm:col-span-2">{error}</p> : null}
        <div className="sm:col-span-2">
          <Button type="submit">{t("sale.admin.accounts")}</Button>
        </div>
      </form>
    </section>
  );
}
