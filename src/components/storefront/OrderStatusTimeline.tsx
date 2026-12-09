"use client";

import { StatusBadge } from "@/components/ui/StatusBadge";
import { useI18n } from "@/components/providers/I18nProvider";
import { customerStageText } from "@/lib/i18n/labels";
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
  const { locale, t } = useI18n();
  const currentStage = customerStageFor(status);
  const currentIndex = CUSTOMER_STAGES.findIndex((stage) => stage.key === currentStage);
  const cancelled = status === "CANCELLED";
  const refunded = status === "REFUNDED" || status === "REFUND_PENDING";

  if (cancelled) {
    return (
      <div>
        <StatusBadge tone="error">{t("store.timeline.cancelled")}</StatusBadge>
        <p className="mt-2 text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
          {t("store.timeline.cancelledBody")}
        </p>
      </div>
    );
  }

  if (refunded) {
    return (
      <div>
        <StatusBadge tone="warning">{t("store.timeline.refund")}</StatusBadge>
        <p className="mt-2 text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
          {t("store.timeline.refundBody")}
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
                {customerStageText(locale, step.key)}
                {current && (
                  <span className="ms-2 text-[0.6875rem] text-[var(--nx-accent)]">{t("store.timeline.current")}</span>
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
