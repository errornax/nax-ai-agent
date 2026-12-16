"use client";

import { useMemo } from "react";

import type { AuditRecord } from "@/lib/audit";
import { orderStatusLabel } from "@/lib/i18n/labels";
import { ORDER_WORKFLOW_STAGES, orderWorkflowStage } from "@/lib/orders/presentation";
import { isFailureStatus } from "@/lib/workflow/order-state-machine";

import { useI18n } from "@/components/providers/I18nProvider";
import { useFormat } from "@/components/providers/useFormat";


/**
 * The order activity timeline.
 *
 * Combines the canonical workflow path with the real audit records, so the
 * timeline shows both where the order should be and what actually happened.
 * It never invents entries.
 */
export function OrderTimeline({
  status,
  audit,
}: {
  status: string;
  audit: AuditRecord[];
}) {
  const { dateTime } = useFormat();
  const { locale, t } = useI18n();
  const currentIndex = useMemo(() => orderWorkflowStage(status), [status]);
  const failed = isFailureStatus(status);

  // Group the audit records by the status changes they caused.
  const transitions = useMemo(
    () =>
      audit
        .filter((entry) => entry.action === "order.status_changed")
        .map((entry) => {
          const detail = entry.detail as { from?: string; to?: string };
          return {
            id: entry.id,
            from: detail.from ?? "",
            to: detail.to ?? "",
            at: entry.createdAt,
          };
        }),
    [audit],
  );

  const otherEvents = useMemo(
    () => audit.filter((entry) => entry.action !== "order.status_changed"),
    [audit],
  );

  return (
    <div className="space-y-6">
      {/* Path */}
      <div>
        <p className="nx-eyebrow mb-3">{t("orders.workflow")}</p>

        {failed ? (
          <div className="rounded-[9px] border border-[var(--nx-error-border)] bg-[var(--nx-error-muted)] px-3.5 py-3">
            <p className="text-[0.8125rem] font-medium text-[var(--nx-error)]">
              {orderStatusLabel(locale, status)}
            </p>
            <p className="mt-1 text-xs text-[var(--nx-text-secondary)]">{t("orders.leftPath")}</p>
          </div>
        ) : (
          <ol className="space-y-0">
            {ORDER_WORKFLOW_STAGES.map((step, index) => {
              const done = currentIndex >= 0 && index <= currentIndex;
              const current = index === currentIndex;

              return (
                <li key={step.key} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <span
                      className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[0.5625rem] font-semibold ${
                        done
                          ? "border-[var(--nx-accent)] bg-[var(--nx-accent)] text-[var(--nx-accent-fg)]"
                          : "border-[var(--nx-border-strong)] text-transparent"
                      }`}
                    >
                      {done ? "✓" : index + 1}
                    </span>
                    {index < ORDER_WORKFLOW_STAGES.length - 1 && (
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
                    {t(`orders.stage.${step.key}` as Parameters<typeof t>[0])}
                    {current && (
                      <>
                        <span className="ms-2 text-[0.6875rem] text-[var(--nx-accent)]">
                          {t("store.timeline.current")}
                        </span>
                        <span className="mt-1 block text-xs text-[var(--nx-text-muted)]">
                          {orderStatusLabel(locale, status)}
                        </span>
                      </>
                    )}
                  </p>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {/* Recorded transitions */}
      {transitions.length > 0 && (
        <div>
          <p className="nx-eyebrow mb-3">{t("orders.transitions")}</p>
          <ul className="space-y-1.5">
            {transitions.map((transition) => (
              <li key={transition.id} className="flex items-center gap-2 text-xs">
                <span className="text-[var(--nx-text-muted)]">{orderStatusLabel(locale, transition.from)}</span>
                <span className="inline-block text-[var(--nx-text-subtle)] rtl:rotate-180" aria-hidden>
                  →
                </span>
                <span className="text-[var(--nx-accent)]">{orderStatusLabel(locale, transition.to)}</span>
                <span className="ms-auto text-[var(--nx-text-subtle)]">
                  {dateTime(transition.at)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Other events */}
      {otherEvents.length > 0 && (
        <div>
          <p className="nx-eyebrow mb-3">{t("orders.otherActivity")}</p>
          <ul className="space-y-1.5">
            {otherEvents.map((event) => (
              <li key={event.id} className="flex items-center gap-2 text-xs">
                <span className="font-mono text-[var(--nx-text-secondary)]">{event.action}</span>
                <span className="ms-auto text-[var(--nx-text-subtle)]">
                  {dateTime(event.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
