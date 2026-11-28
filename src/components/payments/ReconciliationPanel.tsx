"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useAdminFetch } from "@/components/providers/useAdminFetch";

/**
 * Runs the reconciliation engine over the unmatched transactions.
 *
 * The engine proposes matches; it never verifies a payment. A proposal that
 * is ambiguous is left for a human to resolve.
 */
export function ReconciliationPanel() {
  const router = useRouter();
  const { push } = useToast();
  const adminFetch = useAdminFetch();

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
          title: "Reconciliation failed",
          description: payload.error ?? "Please try again.",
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
      push({ tone: "error", title: "Could not reach the server" });
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="nx-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
            Run matching
          </h2>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-[var(--nx-text-muted)]">
            Matching requires the amount, a transfer reference and a date within seven days. An
            amount that fits more than one order is flagged for review rather than assigned.
          </p>
        </div>
        <Button type="button" variant="primary" loading={running} onClick={runReconciliation}>
          Match transactions
        </Button>
      </div>

      {result && (
        <div className="mt-4">
          <div className="flex flex-wrap gap-4 border-t border-[var(--nx-border-subtle)] pt-4 text-[0.8125rem]">
            <span className="text-[var(--nx-text-muted)]">
              <strong className="font-semibold text-[var(--nx-text)]">{result.matched}</strong>{" "}
              matched
            </span>
            <span className="text-[var(--nx-text-muted)]">
              <strong className="font-semibold text-[var(--nx-text)]">{result.needsReview}</strong>{" "}
              need review
            </span>
            <span className="text-[var(--nx-text-muted)]">
              <strong className="font-semibold text-[var(--nx-text)]">{result.unmatched}</strong>{" "}
              unmatched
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
                      {proposal.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--nx-text-secondary)]">
                    {proposal.reason}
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
