"use client";

import { useState } from "react";
import { divMoney, mulMoney, subMoney } from "@/lib/money";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Dialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";
import { useFormat } from "@/components/providers/useFormat";
import { useI18n } from "@/components/providers/I18nProvider";
import {
  approvalStageLabel,
  decisionLabel,
  paymentStatusLabel,
  recordStatusLabel,
  verificationMethodLabel,
} from "@/lib/i18n/labels";

interface PendingItem {
  order: {
    id: string;
    reference: string;
    status: string;
    totalAmount: string;
    currency: string;
    customer: { name: string; email: string };
    items: Array<{ id: string; name: string; quantity: number; unitPrice: string }>;
    payments: Array<{
      id: string;
      provider: string;
      amount: string;
      currency: string;
      status: string;
      gatewayReference: string | null;
      verificationMethod: string | null;
      transferReference: string | null;
    }>;
    purchase: {
      id: string;
      amount: string;
      currency: string;
      status: string;
      supplier: { name: string };
    } | null;
    inspections: Array<{ id: string; status: string; rejectionReason: string | null }>;
    codes: Array<{ id: string }>;
  };
  stage: "payment_approval" | "purchase_approval" | "delivery_authorization";
}

/**
 * The queue of decisions waiting for the administrator.
 *
 * Each item shows the evidence behind the decision, and every action asks
 * for a reason before it can be submitted.
 */
export function ApprovalQueue({ items }: { items: PendingItem[] }) {
  const router = useRouter();
  const { push } = useToast();
  const format = useFormat();
  const { locale, t } = useI18n();
  const adminFetch = useAdminFetch();
  const stageLabel = (stage: PendingItem["stage"]) => approvalStageLabel(locale, stage);
  const shownStatus = (status: string) => {
    const payment = paymentStatusLabel(locale, status);
    return payment === status ? recordStatusLabel(locale, status) : payment;
  };

  const [pending, setPending] = useState<PendingItem | null>(null);
  const [decision, setDecision] = useState<"approve" | "reject" | "request_evidence" | "manual_review">(
    "approve",
  );
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function openDecision(item: PendingItem) {
    setPending(item);
    setDecision("approve");
    setReason("");
  }

  async function submitDecision() {
    if (!pending) return;

    if (reason.trim().length === 0) {
      push({ tone: "error", title: t("approval.reasonTitle") });
      return;
    }

    setSubmitting(true);

    try {
      const response = await adminFetch("/api/approvals/decide", {
        method: "POST",
        body: JSON.stringify({
          orderId: pending.order.id,
          stage: pending.stage,
          decision,
          reason: reason.trim(),
        }),
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        push({
          tone: "error",
          title: t("approval.failed"),
          description: format.apiError(payload.error) ?? t("toast.tryAgain"),
        });
        setSubmitting(false);
        return;
      }

      push({
        tone: "success",
        title: t("approval.recorded"),
        description: t("approval.recordedBody", {
          stage: stageLabel(pending.stage),
          decision: decisionLabel(locale, decision),
        }),
      });

      setPending(null);
      router.refresh();
    } catch {
      push({ tone: "error", title: t("approval.offline") });
    } finally {
      setSubmitting(false);
    }
  }

  if (items.length === 0) {
    return (
      <section className="nx-panel mb-4 p-8 text-center">
        <p className="text-sm font-medium text-[var(--nx-text)]">{t("approval.nothing")}</p>
        <p className="mt-1 text-xs text-[var(--nx-text-muted)]">{t("approval.reachGate")}</p>
      </section>
    );
  }

  return (
    <>
      <div className="mb-4 space-y-3">
        {items.map((item) => {
          const payment = item.order.payments[0];
          const isPayment = item.stage === "payment_approval";
          const isPurchase = item.stage === "purchase_approval";
          const isDelivery = item.stage === "delivery_authorization";

          return (
            <article key={item.order.id} className="nx-panel p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`/orders/${item.order.id}`}
                      className="font-mono text-sm font-semibold text-[var(--nx-accent)] transition hover:underline"
                    >
                      {item.order.reference}
                    </a>
                    <StatusBadge tone="accent" dot>
                      {stageLabel(item.stage)}
                    </StatusBadge>
                  </div>
                  <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
                    {item.order.customer.name} · {item.order.customer.email}
                  </p>
                </div>

                <p className="text-sm font-semibold tabular-nums text-[var(--nx-text)]">
                  {format.money(item.order.totalAmount, item.order.currency)}
                </p>
              </div>

              {/* Products */}
              <ul className="mt-4 space-y-1 border-t border-[var(--nx-border-subtle)] pt-3">
                {item.order.items.map((line) => (
                  <li key={line.id} className="text-xs text-[var(--nx-text-secondary)]">
                    {line.name} × {line.quantity} —{" "}
                    <span className="tabular-nums">
                      {format.money(mulMoney(line.unitPrice, line.quantity), item.order.currency)}
                    </span>
                  </li>
                ))}
              </ul>

              {/* Evidence, per gate */}
              <div className="mt-3 rounded-[9px] border border-[var(--nx-border)] bg-[var(--nx-surface-inset)] p-3.5">
                {isPayment && (
                  <dl className="grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">{t("approval.expected")}</dt>
                      <dd className="tabular-nums text-[var(--nx-text)]">
                        {format.money(item.order.totalAmount, item.order.currency)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">{t("approval.received")}</dt>
                      <dd className="tabular-nums text-[var(--nx-text)]">
                        {payment ? format.money(payment.amount, payment.currency) : "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">{t("common.method")}</dt>
                      <dd className="text-[var(--nx-text)]">
                        {payment
                          ? payment.provider === "urpay"
                            ? t("store.pay.urpayShort")
                            : t("store.pay.bank")
                          : "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">{t("approval.transactionRef")}</dt>
                      <dd className="font-mono text-[var(--nx-text)]">
                        {payment?.gatewayReference ?? "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">{t("approval.verifiedVia")}</dt>
                      <dd className="text-[var(--nx-text)]">
                        {payment?.verificationMethod
                          ? verificationMethodLabel(locale, payment.verificationMethod)
                          : "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">{t("approval.paymentStatus")}</dt>
                      <dd className="text-[var(--nx-text)]">
                        {payment ? shownStatus(payment.status) : "—"}
                      </dd>
                    </div>
                  </dl>
                )}

                {isPurchase && item.order.purchase && (
                  <dl className="grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">{t("common.supplier")}</dt>
                      <dd className="text-[var(--nx-text)]">{item.order.purchase.supplier.name}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">{t("approval.totalCost")}</dt>
                      <dd className="tabular-nums text-[var(--nx-text)]">
                        {format.money(item.order.purchase.amount, item.order.purchase.currency)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">{t("approval.expectedMargin")}</dt>
                      <dd className="tabular-nums text-[var(--nx-text)]">
                        {format.money(
                          subMoney(
                            item.order.totalAmount,
                            divMoney(
                              item.order.purchase.amount,
                              item.order.items.reduce((sum, line) => sum + line.quantity, 0),
                            ),
                          ),
                          item.order.currency,
                        )}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">{t("approval.purchaseStatus")}</dt>
                      <dd className="text-[var(--nx-text)]">{shownStatus(item.order.purchase.status)}</dd>
                    </div>
                  </dl>
                )}

                {isDelivery && (
                  <dl className="grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">{t("approval.paymentApproved")}</dt>
                      <dd className="text-[var(--nx-text)]">
                        {item.order.payments[0]?.status === "ADMIN_APPROVED" ? t("common.yes") : t("common.no")}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">{t("approval.purchaseConfirmed")}</dt>
                      <dd className="text-[var(--nx-text)]">
                        {item.order.purchase?.status
                          ? shownStatus(item.order.purchase.status)
                          : t("approval.notYet")}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">{t("approval.codesAvailable")}</dt>
                      <dd className="text-[var(--nx-text)]">{item.order.codes.length}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--nx-text-muted)]">{t("approval.quality")}</dt>
                      <dd className="text-[var(--nx-text)]">
                        {item.order.inspections[0]?.status
                          ? shownStatus(item.order.inspections[0].status)
                          : t("approval.notInspected")}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3 sm:col-span-2">
                      <dt className="text-[var(--nx-text-muted)]">{t("approval.destination")}</dt>
                      <dd className="font-mono text-[var(--nx-text)]">
                        {item.order.customer.email}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>

              <div className="mt-4 flex justify-end">
                <Button type="button" variant="primary" onClick={() => openDecision(item)}>
                  {t("approval.review")}
                </Button>
              </div>
            </article>
          );
        })}
      </div>

      <Dialog
        open={pending !== null}
        onClose={() => setPending(null)}
        title={pending ? stageLabel(pending.stage) : ""}
        description={
          pending
            ? t("approval.dialog", {
                reference: pending.order.reference,
                name: pending.order.customer.name,
              })
            : ""
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setPending(null)} disabled={submitting}>
              {t("approval.cancel")}
            </Button>
            <Button
              variant={decision === "reject" ? "danger" : "primary"}
              onClick={submitDecision}
              loading={submitting}
            >
              {t("approval.decide")}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["approve", decisionLabel(locale, "approve")],
                ["reject", decisionLabel(locale, "reject")],
                ["request_evidence", decisionLabel(locale, "request_evidence")],
                ["manual_review", decisionLabel(locale, "manual_review")],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setDecision(value)}
                className={`rounded-[9px] border px-3 py-1.5 text-xs font-medium transition ${
                  decision === value
                    ? "border-[var(--nx-accent)] bg-[var(--nx-accent-muted)] text-[var(--nx-accent)]"
                    : "border-[var(--nx-border-strong)] text-[var(--nx-text-secondary)] hover:border-[var(--nx-accent-border)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div>
            <label
              htmlFor="decision-reason"
              className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
            >
              {t("approval.reasonFor")}
            </label>
            <Input
              id="decision-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={t("approval.reason")}
              className="mt-1.5"
            />
          </div>
        </div>
      </Dialog>
    </>
  );
}
