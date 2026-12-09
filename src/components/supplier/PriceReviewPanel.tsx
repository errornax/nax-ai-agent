"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";
import { useFormat } from "@/components/providers/useFormat";
import { useTranslation } from "@/components/providers/I18nProvider";

interface ReviewRow {
  id: string;
  externalProductId: string;
  previousPrice: string;
  newPrice: string;
  changePercent: string;
  currency: string;
  orderId: string | null;
  orderReference: string | null;
  impact: string;
}

/**
 * The price-change review panel.
 *
 * A price increase after the customer checked out pauses the purchase. This
 * panel shows the new margin and asks the administrator to decide. The
 * system never silently purchases at a different price.
 */
export function PriceReviewPanel({ reviews }: { reviews: ReviewRow[] }) {
  const router = useRouter();
  const { push } = useToast();
  const { apiError, money, percent } = useFormat();
  const adminFetch = useAdminFetch();
  const t = useTranslation();
  const [busyId, setBusyId] = useState<string | null>(null);

  async function decide(id: string, decision: "accepted" | "rejected") {
    setBusyId(id);

    try {
      const response = await adminFetch("/api/supplier/price-reviews", {
        method: "POST",
        body: JSON.stringify({ id, decision }),
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        push({
          tone: "error",
          title: t("supplier.decisionFailed"),
          description: apiError(payload.error) ?? t("toast.tryAgain"),
        });
        return;
      }

      push({
        tone: "success",
        title:
          decision === "accepted"
            ? t("supplier.accepted")
            : t("supplier.rejectedPrice"),
      });

      router.refresh();
    } catch {
      push({ tone: "error", title: t("approval.offline") });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="nx-panel border-[var(--nx-warning-border)] overflow-hidden">
      <div className="border-b border-[var(--nx-border)] bg-[var(--nx-warning-muted)] px-4 py-3">
        <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-warning)]">
          {t("supplier.waiting", { count: reviews.length })}
        </h2>
        <p className="mt-0.5 text-[0.6875rem] text-[var(--nx-text-muted)]">
          {t("supplier.paused")}
        </p>
      </div>

      <ul className="divide-y divide-[var(--nx-border-subtle)]">
        {reviews.map((review) => {
          let impact: { previousMargin?: number; currentMargin?: number; marginDelta?: number } = {};
          try {
            impact = JSON.parse(review.impact) as typeof impact;
          } catch {
            impact = {};
          }

          return (
            <li key={review.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[0.8125rem] text-[var(--nx-text)]">
                      {review.externalProductId}
                    </span>
                    {review.orderReference && (
                      <span className="font-mono text-[0.6875rem] text-[var(--nx-text-subtle)]">
                        {review.orderReference}
                      </span>
                    )}
                    <StatusBadge tone="warning" dot>
                      {percent(review.changePercent)} {t("supplier.increase")}
                    </StatusBadge>
                  </div>

                  <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
                    {money(review.previousPrice, review.currency)} → {money(review.newPrice, review.currency)}
                    {impact.currentMargin !== undefined && (
                      <>
                        {` · ${t("supplier.marginWord")} `}
                        {money(impact.previousMargin ?? 0, review.currency)} →{" "}
                        <span
                          className={
                            (impact.currentMargin ?? 0) < 0
                              ? "text-[var(--nx-error)]"
                              : "text-[var(--nx-text)]"
                          }
                        >
                          {money(impact.currentMargin ?? 0, review.currency)}
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex shrink-0 gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={busyId === review.id}
                    onClick={() => decide(review.id, "rejected")}
                  >
                    {t("supplier.reject")}
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={busyId === review.id}
                    onClick={() => decide(review.id, "accepted")}
                  >
                    {t("supplier.accept")}
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
