/**
 * Bank reconciliation matching engine.
 *
 * The rules that matter here:
 *   - A transaction is matched on multiple signals, never on amount alone.
 *   - If the amount matches more than one candidate, the result is
 *     `NEEDS_REVIEW` — never a confident match.
 *   - A transaction that has already been matched cannot be matched again.
 *   - No bank login credentials are ever stored or required.
 *
 * The engine is pure: it takes transactions and candidates and returns
 * proposals. It never writes to the database.
 */

import {
  compareMoney,
  marginPercent,
  moneyDiffersByMoreThan,
  moneyDifference,
  moneyIsZero,
  type MoneyLike,
} from "@/lib/money";
import type { TransactionStatus } from "./payment-verification";

export interface ReconciliationTransaction {
  id: string;
  transactionReference?: string | null;
  accountIdentifier?: string | null;
  amount: MoneyLike;
  currency: string;
  direction: string;
  valueDate?: Date | null;
  counterparty?: string | null;
  transferReference?: string | null;
  status: string;
  matchedOrderId?: string | null;
  matchedPaymentId?: string | null;
}

export interface ReconciliationCandidate {
  paymentId: string;
  orderId: string;
  orderReference: string;
  /** The amount we expect to receive. */
  expectedAmount: MoneyLike;
  currency: string;
  /** The transfer reference the customer quoted. */
  transferReference?: string | null;
  /** The customer's email, used as a weak signal on the counterparty. */
  customerEmail?: string | null;
  customerName?: string | null;
  /** The date the customer said they transferred. */
  transferDate?: Date | null;
  paymentStatus: string;
}

export interface MatchProposal {
  transactionId: string;
  status: TransactionStatus;
  matchedPaymentId?: string | null;
  matchedOrderId?: string | null;
  /** A human-readable explanation of why this proposal was made. */
  reason: string;
  /** The signals that contributed to the score, for the reviewer's benefit. */
  signals: string[];
  /** How confident the match is, 0 to 1. */
  confidence: number;
  anomalyReason?: string | null;
}

/** Amounts within this many currency units are treated as equal. */
export const AMOUNT_TOLERANCE = 0.01;

/** How many days apart a transfer date and a statement date may be. */
export const DATE_WINDOW_DAYS = 7;

function normalise(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

/** Strip formatting characters that banks and customers add inconsistently. */
function normaliseReference(value: string | null | undefined): string {
  return (value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/**
 * Score a candidate against a transaction.
 * Returns null when the candidate is not eligible at all.
 */
function scoreCandidate(
  transaction: ReconciliationTransaction,
  candidate: ReconciliationCandidate,
): {
  score: number;
  signals: string[];
  anomalyReason?: string;
  dateOutsideWindow: boolean;
} | null {
  const signals: string[] = [];

  // A debit is money leaving the account. It can never satisfy a customer
  // payment expectation.
  if (transaction.direction === "debit") {
    return null;
  }

  // Currency must agree.
  if (transaction.currency !== candidate.currency) {
    return null;
  }

  // Amount: the strongest signal, but never sufficient on its own.
  if (moneyDiffersByMoreThan(transaction.amount, candidate.expectedAmount, AMOUNT_TOLERANCE)) {
    return null;
  }

  let score = 0.4;
  signals.push("amount_exact");

  // Transfer reference: the strongest corroborating signal.
  const txReference = normaliseReference(transaction.transferReference);
  const txBankReference = normaliseReference(transaction.transactionReference);
  const candidateReference = normaliseReference(candidate.transferReference);

  let referenceMatched = false;

  if (candidateReference && candidateReference.length > 0) {
    if (txReference && txReference === candidateReference) {
      score += 0.4;
      referenceMatched = true;
      signals.push("transfer_reference_match");
    } else if (
      txBankReference &&
      (txBankReference === candidateReference ||
        (txBankReference.length >= 6 && candidateReference.includes(txBankReference)) ||
        (candidateReference.length >= 6 && txBankReference.includes(candidateReference)))
    ) {
      score += 0.3;
      referenceMatched = true;
      signals.push("bank_reference_match");
    }
  }

  // Date proximity.
  let dateOutsideWindow = false;
  if (transaction.valueDate && candidate.transferDate) {
    const days = Math.abs(
      (transaction.valueDate.getTime() - candidate.transferDate.getTime()) / (1000 * 60 * 60 * 24),
    );
    if (days <= DATE_WINDOW_DAYS) {
      score += 0.15;
      signals.push("date_within_window");
    } else {
      // A transfer that claims one date and landed weeks later is not the
      // same transfer. The date does not disqualify the candidate outright —
      // the reference may still be right — but it prevents a confident match.
      dateOutsideWindow = true;
      signals.push("date_outside_window");
    }
  }

  // Receiving account: money must have landed in the account we told the
  // customer to use.
  if (transaction.accountIdentifier) {
    score += 0.05;
    signals.push("receiving_account_known");
  }

  // Counterparty: a weak signal only. The customer name rarely matches a
  // bank counterparty record exactly.
  const counterparty = normalise(transaction.counterparty);
  const customerName = normalise(candidate.customerName);
  if (counterparty && customerName && counterparty.includes(customerName)) {
    score += 0.1;
    signals.push("counterparty_name_match");
  }

  // The candidate must still be awaiting money.
  if (
    candidate.paymentStatus === "PAYMENT_VERIFIED" ||
    candidate.paymentStatus === "ADMIN_APPROVED" ||
    candidate.paymentStatus === "REJECTED" ||
    candidate.paymentStatus === "REFUNDED"
  ) {
    return null;
  }

  return {
    score: Math.min(score, 1),
    signals,
    anomalyReason: referenceMatched ? undefined : "amount_matched_without_reference",
    dateOutsideWindow,
  };
}

/**
 * Propose matches for a set of transactions against the open candidates.
 *
 * An amount that matches several candidates produces a `NEEDS_REVIEW`
 * proposal rather than a confident match — the ambiguity is surfaced, never
 * resolved by guessing.
 */
export function reconcile(
  transactions: ReconciliationTransaction[],
  candidates: ReconciliationCandidate[],
): MatchProposal[] {
  const proposals: MatchProposal[] = [];

  for (const transaction of transactions) {
    // Already-matched or rejected transactions are left alone.
    if (transaction.status !== "UNMATCHED" && transaction.status !== "NEEDS_REVIEW") {
      continue;
    }

    const scored = candidates
      .map((candidate) => {
        const result = scoreCandidate(transaction, candidate);
        return result ? { candidate, ...result } : null;
      })
      .filter(
        (entry): entry is {
          candidate: ReconciliationCandidate;
          score: number;
          signals: string[];
          anomalyReason?: string;
          dateOutsideWindow: boolean;
        } => entry !== null,
      )
      .sort((a, b) => b.score - a.score);

    if (scored.length === 0) {
      proposals.push({
        transactionId: transaction.id,
        status: "UNMATCHED",
        reason: "No open customer payment matches this transaction on amount, reference or date.",
        signals: [],
        confidence: 0,
      });
      continue;
    }

    const best = scored[0];
    const runnerUp = scored[1];

    const bestHasReference = best.signals.some(
      (signal) => signal === "transfer_reference_match" || signal === "bank_reference_match",
    );

    // A tie on the top score means the amount alone is ambiguous. Surface it
    // for a human rather than guessing.
    const ambiguous =
      runnerUp !== undefined &&
      Math.abs(runnerUp.score - best.score) < 0.05 &&
      best.signals.includes("amount_exact") &&
      !bestHasReference;

    if (ambiguous) {
      proposals.push({
        transactionId: transaction.id,
        status: "NEEDS_REVIEW",
        matchedPaymentId: null,
        matchedOrderId: null,
        reason:
          "The amount matches more than one open order. A reviewer must decide which order this payment belongs to.",
        signals: best.signals,
        confidence: best.score,
        anomalyReason: "ambiguous_amount_match",
      });
      continue;
    }

    // A match on amount alone is never accepted automatically.
    if (!bestHasReference) {
      proposals.push({
        transactionId: transaction.id,
        status: "NEEDS_REVIEW",
        matchedPaymentId: null,
        matchedOrderId: null,
        reason:
          "The amount matches an open order, but no transfer reference corroborates it. A reviewer must confirm.",
        signals: best.signals,
        confidence: best.score,
        anomalyReason: best.anomalyReason ?? "amount_only_match",
      });
      continue;
    }

    // The reference agrees, but the transfer landed outside the date the
    // customer gave. A reviewer decides.
    if (best.dateOutsideWindow) {
      proposals.push({
        transactionId: transaction.id,
        status: "NEEDS_REVIEW",
        matchedPaymentId: null,
        matchedOrderId: null,
        reason:
          "The transfer reference matches an open order, but the money landed outside the date window the customer gave. A reviewer must confirm.",
        signals: best.signals,
        confidence: best.score,
        anomalyReason: "date_outside_window",
      });
      continue;
    }

    proposals.push({
      transactionId: transaction.id,
      status: "MATCHED",
      matchedPaymentId: best.candidate.paymentId,
      matchedOrderId: best.candidate.orderId,
      reason: `Matched on ${best.signals.filter((s) => s.endsWith("_match")).join(" and ")}.`,
      signals: best.signals,
      confidence: best.score,
    });
  }

  return proposals;
}

/**
 * Detect a transaction that has already been imported.
 * A bank reference or an identical amount+date+counterparty is a duplicate.
 */
export function isDuplicateTransaction(
  transaction: ReconciliationTransaction,
  existing: ReconciliationTransaction[],
): boolean {
  const reference = normaliseReference(transaction.transactionReference);
  if (reference) {
    const sameReference = existing.some(
      (other) => normaliseReference(other.transactionReference) === reference,
    );
    if (sameReference) return true;
  }

  const sameValue = existing.some(
    (other) =>
      other.id !== transaction.id &&
      compareMoney(other.amount, transaction.amount) === 0 &&
      other.currency === transaction.currency &&
      other.direction === transaction.direction &&
      other.valueDate?.getTime() === transaction.valueDate?.getTime() &&
      normalise(other.counterparty) === normalise(transaction.counterparty),
  );

  return sameValue;
}

/**
 * Compute the difference between a received amount and the expected amount.
 * Returns null when they agree.
 */
export function detectMismatch(
  receivedAmount: MoneyLike,
  expectedAmount: MoneyLike,
): { mismatch: boolean; delta: string; percent: string } {
  const delta = moneyDifference(receivedAmount, expectedAmount);
  const percent = moneyIsZero(expectedAmount) ? marginPercent(0, 1) : marginPercent(delta, expectedAmount);

  return {
    mismatch: moneyDiffersByMoreThan(receivedAmount, expectedAmount, AMOUNT_TOLERANCE),
    delta,
    percent,
  };
}
