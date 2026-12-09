"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";
import { useFormat } from "@/components/providers/useFormat";
import { useI18n } from "@/components/providers/I18nProvider";
import { orderStatusLabel } from "@/lib/i18n/labels";

interface DeliveryOrder {
  id: string;
  reference: string;
  status: string;
  totalAmount: string;
  currency: string;
  customer: { name: string; email: string };
  items: Array<{ id: string; name: string; quantity: number }>;
  codes: Array<{ id: string; status: string }>;
  purchase: { status: string; externalReference: string | null } | null;
  inspections: Array<{ id: string; status: string; rejectionReason: string | null }>;
  approvals: Array<{ stage: string; status: string }>;
  deliveries: Array<{ id: string; status: string; recipient: string | null }>;
  emails: Array<{ id: string; status: string; codeCount: number }>;
}

function hasApproval(approvals: DeliveryOrder["approvals"], stage: string): boolean {
  return approvals.some((approval) => approval.stage === stage && approval.status === "approved");
}

/**
 * The delivery queue.
 *
 * Each order shows which of the delivery conditions are satisfied, and the
 * delivery action only becomes available when every one of them holds.
 */
export function DeliveryQueue({ orders }: { orders: DeliveryOrder[] }) {
  const router = useRouter();
  const { push } = useToast();
  const format = useFormat();
  const adminFetch = useAdminFetch();
  const { locale, t } = useI18n();

  const [submitting, setSubmitting] = useState<string | null>(null);

  async function prepareDelivery(orderId: string) {
    setSubmitting(orderId);

    try {
      const response = await adminFetch("/api/deliveries/prepare", {
        method: "POST",
        body: JSON.stringify({ orderId }),
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        push({
          tone: "error",
          title: t("delivery.prepareFailed"),
          description: format.apiError(payload.error) ?? t("toast.tryAgain"),
        });
        setSubmitting(null);
        return;
      }

      push({ tone: "success", title: t("delivery.prepared") });
      router.refresh();
    } catch {
      push({ tone: "error", title: t("approval.offline") });
    } finally {
      setSubmitting(null);
    }
  }

  if (orders.length === 0) {
    return (
      <section className="nx-panel mb-4">
        <EmptyState
          title={t("empty.delivery.title")}
          description={t("empty.delivery.description")}
        />
      </section>
    );
  }

  return (
    <div className="mb-4 space-y-3">
      {orders.map((order) => {
        const latestInspection = order.inspections[0];
        const rejected = latestInspection?.status === "rejected";

        const conditions = [
          {
            id: "payment",
            label: t("delivery.paymentApproved"),
            met: hasApproval(order.approvals, "payment_approval"),
          },
          {
            id: "purchase",
            label: t("delivery.purchaseConfirmed"),
            met: order.purchase !== null && ["executed", "completed", "confirmed"].includes(order.purchase.status),
          },
          {
            id: "code",
            label: t("delivery.codeAvailable"),
            met: order.codes.length > 0,
          },
          {
            id: "quality",
            label: t("delivery.qualityPassed"),
            met: latestInspection?.status === "passed",
          },
          {
            id: "delivery",
            label: t("delivery.authorised"),
            met: hasApproval(order.approvals, "delivery_authorization"),
          },
        ];

        const ready = conditions.every((condition) => condition.met) && !rejected;
        const delivered = order.deliveries.some((delivery) =>
          ["authorized", "in_progress", "delivered"].includes(delivery.status),
        );

        return (
          <article key={order.id} className="nx-panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`/orders/${order.id}`}
                    dir="ltr"
                    className="font-mono text-sm font-semibold text-[var(--nx-accent)] transition hover:underline"
                  >
                    {order.reference}
                  </a>
                  <StatusBadge tone={rejected ? "error" : "neutral"} dot>
                    {orderStatusLabel(locale, order.status)}
                  </StatusBadge>
                  {delivered && <StatusBadge tone="success">{t("delivery.delivered")}</StatusBadge>}
                </div>
                <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
                  {order.customer.name} · <span dir="ltr">{order.customer.email}</span>
                </p>
                <p className="mt-0.5 text-xs text-[var(--nx-text-subtle)]">
                  {order.items.map((item) => `${item.name} ×${item.quantity}`).join(", ")}
                </p>
              </div>

              <p className="text-sm font-semibold tabular-nums text-[var(--nx-text)]">
                {format.money(order.totalAmount, order.currency)}
              </p>
            </div>

            {rejected && (
              <div className="mt-3 rounded-[9px] border border-[var(--nx-error-border)] bg-[var(--nx-error-muted)] px-3.5 py-3">
                <p className="text-xs font-medium text-[var(--nx-error)]">
                  {t("delivery.rejected")}
                </p>
                {latestInspection?.rejectionReason && (
                  <p className="mt-1 text-xs text-[var(--nx-text-secondary)]">
                    {latestInspection.rejectionReason}
                  </p>
                )}
              </div>
            )}

            <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {conditions.map((condition) => (
                <li
                  key={condition.id}
                  className="flex items-center gap-1.5 text-[0.6875rem]"
                >
                  <span
                    className={`inline-block h-1.5 w-1.5 rounded-full ${
                      condition.met ? "bg-[var(--nx-success)]" : "bg-[var(--nx-border-strong)]"
                    }`}
                  />
                  <span
                    className={
                      condition.met ? "text-[var(--nx-text-secondary)]" : "text-[var(--nx-text-subtle)]"
                    }
                  >
                    {condition.label}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-4 flex items-center justify-between gap-3">
              <span className="text-xs text-[var(--nx-text-subtle)]">
                {t("delivery.codes", { count: order.codes.length })}
                {order.purchase?.externalReference
                  ? ` · ${t("delivery.supplierRef", { reference: order.purchase.externalReference })}`
                  : ""}
              </span>

              {!delivered && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={!ready}
                  loading={submitting === order.id}
                  onClick={() => prepareDelivery(order.id)}
                >
                  {ready ? t("delivery.prepare") : t("delivery.notReady")}
                </Button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
