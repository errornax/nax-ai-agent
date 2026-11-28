"use client";

import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  CUSTOMER_STAGES,
  customerStageFor,
  type CustomerStageKey,
} from "@/lib/workflow/customer-progress";

/**
 * A read-only timeline of the order workflow for the customer.
 *
 * The stages are derived from the real state machine, so what the customer
 * sees is exactly where the order actually is. Internal statuses, approval
 * gates and failure reasons are never shown.
 */
export function OrderStatusTimeline({ status }: { status: string }) {
  const currentStage = customerStageFor(status);
  const currentIndex = CUSTOMER_STAGES.findIndex((stage) => stage.key === currentStage);
  const cancelled = status === "CANCELLED";
  const refunded = status === "REFUNDED" || status === "REFUND_PENDING";

  if (cancelled) {
    return (
      <div>
        <StatusBadge tone="error">This order was cancelled</StatusBadge>
        <p className="mt-2 text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
          This order will not be completed. If you were charged, a refund will be arranged and
          you will be notified.
        </p>
      </div>
    );
  }

  if (refunded) {
    return (
      <div>
        <StatusBadge tone="warning">A refund is being arranged</StatusBadge>
        <p className="mt-2 text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
          We are returning your payment. You will be notified once it has been processed.
        </p>
      </div>
    );
  }

  return (
    <div>
      <ol className="space-y-0">
        {CUSTOMER_STAGES.map((step, index) => {
          const done = currentIndex >= 0 && index <= currentIndex;
          const current = index === currentIndex;

          return (
            <li key={step.key} className="flex gap-3">
              <div className="flex flex-col items-center">
                <span
                  className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[0.5625rem] font-semibold ${
                    done
                      ? "border-[var(--nx-accent)] bg-[var(--nx-accent)] text-[var(--nx-accent-fg)]"
                      : "border-[var(--nx-border-strong)] bg-transparent text-transparent"
                  }`}
                >
                  {done ? "✓" : index + 1}
                </span>
                {index < CUSTOMER_STAGES.length - 1 && (
                  <span
                    className={`w-px flex-1 ${
                      index < currentIndex ? "bg-[var(--nx-accent)]" : "bg-[var(--nx-border)]"
                    }`}
                    style={{ minHeight: "1.25rem" }}
                  />
                )}
              </div>

              <p
                className={`pb-4 text-[0.8125rem] leading-tight ${
                  current
                    ? "font-medium text-[var(--nx-text)]"
                    : done
                      ? "text-[var(--nx-text-secondary)]"
                      : "text-[var(--nx-text-subtle)]"
                }`}
              >
                {step.label}
                {current && (
                  <span className="ms-2 text-[0.6875rem] text-[var(--nx-accent)]">current</span>
                )}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export type { CustomerStageKey };
