"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";
import { useFormat } from "@/components/providers/useFormat";
import { useI18n } from "@/components/providers/I18nProvider";

interface StaleDispatch {
  id: string;
  orderReference: string;
  codeCount: number;
  createdAt: string;
}

/**
 * Manual recovery for a delivery email left in `sending`.
 *
 * The action records `unknown`. It does not send the message again.
 */
export function EmailRecoveryPanel({ dispatches }: { dispatches: StaleDispatch[] }) {
  const router = useRouter();
  const { push } = useToast();
  const format = useFormat();
  const adminFetch = useAdminFetch();
  const { t } = useI18n();
  const [submitting, setSubmitting] = useState<string | null>(null);

  async function recover(dispatchId: string) {
    setSubmitting(dispatchId);
    try {
      const response = await adminFetch("/api/deliveries/email-recovery", {
        method: "POST",
        body: JSON.stringify({ dispatchId }),
      });
      const payload = (await response.json()) as { error?: string; explanation?: string };
      if (!response.ok) {
        push({
          tone: "error",
          title: t("delivery.recovery.failed"),
          description: format.apiError(payload.error) ?? t("toast.tryAgain"),
        });
        setSubmitting(null);
        return;
      }
      push({
        tone: "success",
        title: t("delivery.recovery.done"),
        description: payload.explanation,
      });
      router.refresh();
    } catch {
      push({ tone: "error", title: t("approval.offline") });
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <section className="nx-panel mb-4 space-y-3 p-4">
      <div>
        <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("delivery.recovery.title")}</h2>
        <p className="mt-1 text-sm text-[var(--nx-text-muted)]">{t("delivery.recovery.body")}</p>
      </div>
      {dispatches.length === 0 ? (
        <p className="text-sm text-[var(--nx-text-muted)]">{t("delivery.recovery.empty")}</p>
      ) : (
        <ul className="space-y-2">
          {dispatches.map((dispatch) => (
            <li
              key={dispatch.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--nx-border)] px-3 py-2"
            >
              <div className="text-sm">
                <span className="font-medium text-[var(--nx-text)]">{dispatch.orderReference}</span>
                <span className="ms-2 text-[var(--nx-text-muted)]">
                  {t("delivery.codes", { count: dispatch.codeCount })}
                </span>
              </div>
              <Button
                type="button"
                disabled={submitting === dispatch.id}
                onClick={() => recover(dispatch.id)}
              >
                {t("delivery.recovery.action")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
