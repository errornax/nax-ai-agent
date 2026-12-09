"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";
import { useFormat } from "@/components/providers/useFormat";
import { useTranslation } from "@/components/providers/I18nProvider";
import type { TranslationKey } from "@/lib/i18n/translations";

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string;

const RECON_STATUSES = ["MATCHED", "UNMATCHED", "NEEDS_REVIEW", "DUPLICATE"] as const;

function proposalStatusLabel(t: Translate, status: string): string {
  if ((RECON_STATUSES as readonly string[]).includes(status)) {
    return t(`recon.${status}` as TranslationKey);
  }
  return status;
}

const RECON_REASONS = {
  "No open customer payment matches this transaction on amount, reference or date.": "recon.reason.none",
  "The amount matches more than one open order. A reviewer must decide which order this payment belongs to.":
    "recon.reason.ambiguous",
  "The amount matches an open order, but no transfer reference corroborates it. A reviewer must confirm.":
    "recon.reason.amountOnly",
  "The transfer reference matches an open order, but the money landed outside the date window the customer gave. A reviewer must confirm.":
    "recon.reason.dateWindow",
} as const satisfies Record<string, TranslationKey>;

function proposalReason(t: Translate, reason: string): string {
  const key = RECON_REASONS[reason as keyof typeof RECON_REASONS];
  if (key) return t(key);
  const matched = /^Matched on (.+)\.$/.exec(reason);
  if (matched?.[1]) return t("recon.reason.matchedOn", { signals: matched[1] });
  return reason;
}

/**
 * Runs the reconciliation engine over the unmatched transactions.
 *
 * The engine proposes matches; it never verifies a payment. A proposal that
 * is ambiguous is left for a human to resolve.
 */
export function ReconciliationPanel() {
  const router = useRouter();
  const { push } = useToast();
  const format = useFormat();
  const adminFetch = useAdminFetch();
  const t = useTranslation();

  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{
    matched: number;
    needsReview: number;
    unmatched: number;
    proposals: Array<{
      transactionId: string;
      status: string;
      reason: string;
      signals: string[];
      confidence: number;
      matchedOrderId?: string | null;
    }>;
  } | null>(null);

  async function runReconciliation() {
    setRunning(true);

    try {
      const response = await adminFetch("/api/payments/reconcile", {
        method: "POST",
        body: JSON.stringify({}),
      });

      const payload = (await response.json()) as {
        error?: string;
        matched?: number;
        needsReview?: number;
        unmatched?: number;
        proposals?: Array<{
          transactionId: string;
          status: string;
          reason: string;
          signals: string[];
          confidence: number;
          matchedOrderId?: string | null;
        }>;
      };

      if (!response.ok) {
        push({
          tone: "error",
          title: t("recon.failed"),
          description: format.apiError(payload.error) ?? t("toast.tryAgain"),
        });
        setRunning(false);
        return;
      }

      setResult({
        matched: payload.matched ?? 0,
        needsReview: payload.needsReview ?? 0,
        unmatched: payload.unmatched ?? 0,
        proposals: payload.proposals ?? [],
      });

      router.refresh();
    } catch {
      push({ tone: "error", title: t("approval.offline") });
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="nx-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
            {t("recon.run")}
          </h2>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-[var(--nx-text-muted)]">
            {t("recon.runBody")}
          </p>
        </div>
        <Button type="button" variant="primary" loading={running} onClick={runReconciliation}>
          {t("recon.match")}
        </Button>
      </div>

      {result && (
        <div className="mt-4">
          <div className="flex flex-wrap gap-4 border-t border-[var(--nx-border-subtle)] pt-4 text-[0.8125rem]">
            <span className="text-[var(--nx-text-muted)]">
              {t("recon.matchedCount", { count: result.matched })}
            </span>
            <span className="text-[var(--nx-text-muted)]">
              {t("recon.reviewCount", { count: result.needsReview })}
            </span>
            <span className="text-[var(--nx-text-muted)]">
              {t("recon.unmatchedCount", { count: result.unmatched })}
            </span>
          </div>

          {result.proposals.length > 0 && (
            <ul className="mt-4 space-y-2">
              {result.proposals.map((proposal) => (
                <li
                  key={proposal.transactionId}
                  className="rounded-[9px] border border-[var(--nx-border)] bg-[var(--nx-surface-inset)] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[0.6875rem] text-[var(--nx-text-muted)]">
                      {proposal.transactionId.slice(0, 12)}
                    </span>
                    <span className="text-[0.6875rem] uppercase tracking-wide text-[var(--nx-text-subtle)]">
                      {proposalStatusLabel(t, proposal.status)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--nx-text-secondary)]">
                    {proposalReason(t, proposal.reason)}
                  </p>
                  {proposal.signals.length > 0 && (
                    <p className="mt-1 font-mono text-[0.625rem] text-[var(--nx-text-subtle)]">
                      {proposal.signals.join(" · ")}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
