"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";

interface ReviewRow {
  id: string;
  externalProductId: string;
  previousPrice: number;
  newPrice: number;
  changePercent: number;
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
  const adminFetch = useAdminFetch();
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
          title: "The decision was not recorded",
          description: payload.error ?? "Please try again.",
        });
        return;
      }

      push({
        tone: "success",
        title:
          decision === "accepted"
            ? "The new price was accepted"
            : "The price change was rejected",
      });

      router.refresh();
    } catch {
      push({ tone: "error", title: "Could not reach the server" });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="nx-panel border-[var(--nx-warning-border)] overflow-hidden">
      <div className="border-b border-[var(--nx-border)] bg-[var(--nx-warning-muted)] px-4 py-3">
        <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-warning)]">
          {reviews.length} price change{reviews.length === 1 ? "" : "s"} waiting for your review
        </h2>
        <p className="mt-0.5 text-[0.6875rem] text-[var(--nx-text-muted)]">
          The supplier price moved after the customer checked out. The purchase is paused until you
          decide.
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
                      {review.changePercent.toFixed(1)}% increase
                    </StatusBadge>
                  </div>

                  <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
                    {review.previousPrice.toFixed(2)} → {review.newPrice.toFixed(2)}{" "}
                    {review.currency}
                    {impact.currentMargin !== undefined && (
                      <>
                        {" · margin "}
                        {(impact.previousMargin ?? 0).toFixed(2)} →{" "}
                        <span
                          className={
                            (impact.currentMargin ?? 0) < 0
                              ? "text-[var(--nx-error)]"
                              : "text-[var(--nx-text)]"
                          }
                        >
                          {(impact.currentMargin ?? 0).toFixed(2)}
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
                    Reject
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={busyId === review.id}
                    onClick={() => decide(review.id, "accepted")}
                  >
                    Accept new price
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
