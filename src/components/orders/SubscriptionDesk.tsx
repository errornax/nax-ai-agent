"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAdminFetch } from "@/components/providers/useAdminFetch";
import { useTranslation } from "@/components/providers/I18nProvider";
import { useFormat } from "@/components/providers/useFormat";
import { canRetryDeliveryEmail, type SaleStage } from "@/lib/workflow/subscription-sale";

export function SubscriptionDesk({
  orderId,
  stage,
  failureReason,
  transferReference,
  handoff,
  emailStatus,
  canViewActivation,
  canEditActivation,
  canDeliver,
  canReviewPayment,
}: {
  orderId: string;
  stage: SaleStage;
  failureReason: string | null;
  transferReference: string | null;
  emailStatus: string | null;
  canViewActivation: boolean;
  canEditActivation: boolean;
  canDeliver: boolean;
  canReviewPayment: boolean;
  handoff: {
    activationCode: string | null;
    activationMethod: string;
    instructions: string;
    startsAt: string;
    endsAt: string;
    notes: string;
    status: string;
  } | null;
}) {
  const t = useTranslation();
  const format = useFormat();
  const adminFetch = useAdminFetch();
  const router = useRouter();
  const [bankReference, setBankReference] = useState(transferReference ?? "");
  const [reason, setReason] = useState("");
  const [code, setCode] = useState(canViewActivation ? (handoff?.activationCode ?? "") : "");
  const [method, setMethod] = useState(handoff?.activationMethod ?? "");
  const [instructions, setInstructions] = useState(handoff?.instructions ?? "");
  const [startsAt, setStartsAt] = useState(handoff?.startsAt ?? "");
  const [endsAt, setEndsAt] = useState(handoff?.endsAt ?? "");
  const [notes, setNotes] = useState(handoff?.notes ?? "");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function send(body: Record<string, string>) {
    setPending(true);
    setMessage(null);
    try {
      const response = await adminFetch(`/api/orders/${orderId}/subscription`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as { error?: string; emailStatus?: string };
      if (!response.ok) {
        setMessage(format.apiError(payload.error) ?? t("toast.checkDetails"));
        setPending(false);
        return;
      }
      setMessage(payload.emailStatus ? payload.emailStatus : "ok");
      router.refresh();
    } catch {
      setMessage(t("auth.offline"));
    }
    setPending(false);
  }

  const canReview = stage === "RECEIPT_UPLOADED" || stage === "PAYMENT_UNDER_REVIEW" || stage === "PAYMENT_REJECTED";
  const canPrepare = stage === "PAYMENT_CONFIRMED" || stage === "ACTIVATION_PREPARATION" || stage === "READY_FOR_DELIVERY";
  const delivered = stage === "DELIVERED" || stage === "DELIVERY_FAILED";

  return (
    <section className="nx-panel space-y-4 p-5">
      <h2 className="text-sm font-semibold text-[var(--nx-text)]">{t("sale.admin.prepare")}</h2>
      {failureReason ? <p className="text-sm text-[var(--nx-warning)]">{failureReason}</p> : null}
      {message ? <p className="text-sm text-[var(--nx-text-muted)]">{message}</p> : null}

      {canReview && canReviewPayment ? (
        <div className="space-y-3">
          <Input label={t("sale.admin.bankRef")} value={bankReference} onChange={(event) => setBankReference(event.target.value)} />
          <Input label={t("sale.admin.reason")} value={reason} onChange={(event) => setReason(event.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={pending} onClick={() => send({ action: "confirm_payment", bankReference, reason })}>
              {t("sale.admin.accept")}
            </Button>
            <Button type="button" variant="danger" disabled={pending} onClick={() => send({ action: "reject_receipt", reason })}>
              {t("sale.admin.reject")}
            </Button>
            <Button type="button" variant="secondary" disabled={pending} onClick={() => send({ action: "request_reupload", reason })}>
              {t("sale.admin.reupload")}
            </Button>
          </div>
        </div>
      ) : null}

      {canPrepare && canViewActivation ? (
        <div className="space-y-3">
          {canEditActivation ? (
            <Input label={t("sale.admin.code")} value={code} onChange={(event) => setCode(event.target.value)} autoComplete="off" />
          ) : (
            <p className="font-mono text-sm text-[var(--nx-text)]">{handoff?.activationCode}</p>
          )}
          <Input label={t("sale.admin.method")} value={method} onChange={(event) => setMethod(event.target.value)} />
          <label className="block text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]">
            {t("sale.admin.steps")}
            <textarea
              className="mt-1.5 min-h-24 w-full rounded-[10px] border border-[var(--nx-border)] bg-[var(--nx-surface)] px-3 py-2 text-sm text-[var(--nx-text)]"
              value={instructions}
              onChange={(event) => setInstructions(event.target.value)}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label={t("sale.admin.start")} type="date" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} />
            <Input label={t("sale.admin.end")} type="date" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} />
          </div>
          <Input label={t("sale.admin.notes")} value={notes} onChange={(event) => setNotes(event.target.value)} />
          <div className="flex flex-wrap gap-2">
            {canEditActivation ? (
              <Button
                type="button"
                variant="secondary"
                disabled={pending}
                onClick={() => send({ action: "save", activationCode: code, activationMethod: method, instructions, startsAt, endsAt, notes })}
              >
                {t("sale.admin.save")}
              </Button>
            ) : null}
            {canEditActivation ? (
              <Button type="button" variant="secondary" disabled={pending || handoff?.status === "none"} onClick={() => send({ action: "ready" })}>
                {t("sale.admin.ready")}
              </Button>
            ) : null}
            {canDeliver ? (
              <Button type="button" disabled={pending || handoff?.status !== "ready"} onClick={() => send({ action: "deliver" })}>
                {t("sale.admin.deliver")}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {canPrepare && !canViewActivation ? (
        <p className="text-sm text-[var(--nx-text-muted)]">{t("sale.admin.codeHidden")}</p>
      ) : null}

      {delivered ? (
        <div className="space-y-2">
          {canViewActivation ? (
            <p className="font-mono text-sm text-[var(--nx-text)]">{handoff?.activationCode}</p>
          ) : (
            <p className="text-sm text-[var(--nx-text-muted)]">{t("sale.admin.codeHidden")}</p>
          )}
          <p className="text-sm text-[var(--nx-text-muted)]">{emailStatus ?? ""}</p>
          {canDeliver && canRetryDeliveryEmail(emailStatus) ? (
            <Button type="button" variant="secondary" disabled={pending} onClick={() => send({ action: "retry_email" })}>
              {t("sale.admin.retry")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
