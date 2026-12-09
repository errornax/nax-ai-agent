import { enforceApiPermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import {
  collectReconciliationCandidates,
  collectUnmatchedTransactions,
} from "@/lib/services/payment-service";
import { applyMatchProposals } from "@/lib/services/statement-service";
import { reconcile } from "@/lib/workflow/reconciliation";

export const dynamic = "force-dynamic";

/**
 * Run the reconciliation engine over the unmatched transactions.
 *
 * The engine proposes matches. A transaction is only matched when the
 * amount, a transfer reference and a date window all agree, and it is left
 * for review when the amount alone is ambiguous.
 */
export async function POST(request: Request) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );

  if (!csrfValid) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const auth = await enforceApiPermission("bank_statements.import");
  if (auth instanceof Response) return auth;
  const session = auth;

  const [transactions, candidates] = await Promise.all([
    collectUnmatchedTransactions(),
    collectReconciliationCandidates(),
  ]);

  const proposals = reconcile(transactions, candidates);

  const result = await applyMatchProposals(
    proposals.map((proposal) => ({
      transactionId: proposal.transactionId,
      status: proposal.status,
      matchedPaymentId: proposal.matchedPaymentId ?? null,
      matchedOrderId: proposal.matchedOrderId ?? null,
      reason: proposal.reason,
      anomalyReason: proposal.anomalyReason ?? null,
    })),
    session.userId,
  );

  return Response.json({
    matched: result.matched,
    needsReview: result.needsReview,
    unmatched: proposals.filter((proposal) => proposal.status === "UNMATCHED").length,
    proposals: proposals.map((proposal) => ({
      transactionId: proposal.transactionId,
      status: proposal.status,
      reason: proposal.reason,
      signals: proposal.signals,
      confidence: proposal.confidence,
      matchedOrderId: proposal.matchedOrderId ?? null,
    })),
  });
}
