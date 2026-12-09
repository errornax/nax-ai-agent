/**
 * Decisions for the order-email outbox.
 *
 * These functions do not send mail and do not touch a database. The store
 * applies them with one conditional update so two workers cannot both win.
 */

export const ORDER_NOTICE_KIND = "order_created";
export const MAX_NOTICE_ATTEMPTS = 3;
export const CLAIM_EXPIRY_MS = 2 * 60 * 1000;

/** Delays after attempt 1 and attempt 2. Attempt 3 does not get another delay. */
export const RETRY_BACKOFF_MS = [60_000, 5 * 60_000] as const;

export const NOTICE_STATUSES = [
  "pending",
  "processing",
  "failed",
  "sent",
  "uncertain",
  "dead_letter",
] as const;

export type NoticeStatus = (typeof NOTICE_STATUSES)[number];

export interface NoticeFailurePlan {
  status: "failed" | "dead_letter";
  nextAttemptAt: Date | null;
}

export function noticeIdempotencyKey(orderId: string): string {
  return `order-created:${orderId}`;
}

/**
 * A known rejection can be retried until three attempts are spent.
 * Authentication and configuration failures are not retried.
 * An uncertain result is never given a next attempt by this function.
 */
export function planKnownFailure(
  attempts: number,
  retryable: boolean,
  now: Date,
): NoticeFailurePlan {
  if (!retryable || attempts >= MAX_NOTICE_ATTEMPTS) {
    return { status: "dead_letter", nextAttemptAt: null };
  }
  const delay = RETRY_BACKOFF_MS[Math.max(0, attempts - 1)] ?? RETRY_BACKOFF_MS[RETRY_BACKOFF_MS.length - 1];
  return { status: "failed", nextAttemptAt: new Date(now.getTime() + delay) };
}

export function claimHasExpired(claimedAt: Date, now: Date): boolean {
  return now.getTime() - claimedAt.getTime() >= CLAIM_EXPIRY_MS;
}

/**
 * Whether a worker may claim this row.
 *
 * `processing` is never claimable, even after the claim time expires.
 * Expiry is resolved by moving the row to `uncertain`, not by sending again.
 */
export function canClaim(input: {
  status: NoticeStatus;
  attempts: number;
  claimId: string | null;
  nextAttemptAt: Date | null;
  now: Date;
}): boolean {
  if (input.claimId) return false;
  if (input.status !== "pending" && input.status !== "failed") return false;
  if (input.attempts >= MAX_NOTICE_ATTEMPTS) return false;
  if (input.nextAttemptAt && input.nextAttemptAt.getTime() > input.now.getTime()) return false;
  return true;
}

export function secretsMatch(expected: string, supplied: string): boolean {
  const left = Buffer.from(expected);
  const right = Buffer.from(supplied);
  if (left.length === 0 || left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left[index]! ^ right[index]!;
  }
  return mismatch === 0;
}
