/**
 * One administrator email notice for a new order.
 *
 * The row is inserted in the order transaction. Sending happens later and
 * updates that same row. A missing provider does not claim the row and does
 * not report the message as sent.
 */

import { appConfig } from "@/config";
import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import type { OrderTx } from "@/lib/services/order-write-lock";
import { renderNewOrderEmail, trustedOrigin, type NewOrderEmailFacts } from "@/lib/email/order-notice-template";
import { classifyProviderFailure, resolveEmailProvider, type EmailProvider } from "@/lib/email/provider";
import {
  noticeIdempotencyKey,
  planKnownFailure,
  type NoticeStatus,
} from "@/lib/email/outbox-policy";
import {
  claimNextDueNotice,
  claimOrderEmailNotice,
  expireProcessingClaims,
  finishClaim,
  insertOrderEmailNotice,
  readOrderEmailNotice,
  type StoredNotice,
} from "@/lib/email/outbox-store";

export { noticeIdempotencyKey, planKnownFailure };
export const ORDER_CREATED_EVENT = "order_created";
export const MAX_NOTICE_ATTEMPTS = 3;

export interface NewOrderNoticeInput {
  orderId: string;
  reference: string;
  customerName: string;
  packages: string[];
  amount: string;
  currency: string;
  createdAt: string;
}

export function applicationBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return trustedOrigin(env.NEXT_PUBLIC_APP_URL ?? "", env.NODE_ENV ?? "development");
}

/** The configured origin, still unvalidated. Rendering rejects an unsafe value. */
function configuredBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.NEXT_PUBLIC_APP_URL ?? "";
}

/**
 * Insert the outbox row once.
 *
 * The caller is inside the order transaction. A repeated call hits the
 * unique key and leaves the existing row in place.
 */
export async function recordNewOrderNotice(
  tx: OrderTx,
  input: NewOrderNoticeInput,
): Promise<{ id: string | null; created: boolean }> {
  const recorded = await insertOrderEmailNotice(tx, { orderId: input.orderId });
  if (!recorded.created || !recorded.id) return recorded;
  await writeAuditLog(
    {
      entityType: "OrderEmailNotice",
      entityId: recorded.id,
      orderId: input.orderId,
      action: "email.order_notice_recorded",
      actorId: null,
      detail: { reference: input.reference, status: "pending", kind: ORDER_CREATED_EVENT },
    },
    tx,
  );
  return recorded;
}

export async function deliverNewOrderNotice(
  orderId: string,
  options?: { provider?: EmailProvider; baseUrl?: string },
): Promise<{ status: NoticeStatus | "pending"; sent: boolean; reason?: string }> {
  const resolved = options?.provider
    ? { enabled: true as const, provider: options.provider }
    : resolveEmailProvider();
  if (!resolved.enabled) {
    return { status: "pending", sent: false, reason: "Email delivery is disabled." };
  }
  const claim = await claimOrderEmailNotice(orderId);
  if (!claim) {
    const current = await readOrderEmailNotice(orderId);
    return {
      status: current?.status ?? "pending",
      sent: current?.status === "sent",
      reason: current?.failureReason ?? undefined,
    };
  }
  return completeClaim(claim, resolved.provider, options?.baseUrl ?? configuredBaseUrl());
}

/**
 * Recover interrupted claims, then send due notices when a provider exists.
 *
 * An expired claim becomes uncertain and is not sent by this pass.
 */
export async function runEmailOutbox(options?: {
  provider?: EmailProvider;
  baseUrl?: string;
  limit?: number;
}): Promise<{ recovered: number; processed: number; disabled: boolean }> {
  const recovered = await expireProcessingClaims();
  const resolved = options?.provider
    ? { enabled: true as const, provider: options.provider }
    : resolveEmailProvider();
  if (!resolved.enabled) return { recovered, processed: 0, disabled: true };

  const limit = options?.limit ?? 10;
  let processed = 0;
  for (let index = 0; index < limit; index += 1) {
    const claim = await claimNextDueNotice();
    if (!claim) break;
    await completeClaim(claim, resolved.provider, options?.baseUrl ?? configuredBaseUrl());
    processed += 1;
  }
  return { recovered, processed, disabled: false };
}

async function completeClaim(
  claim: StoredNotice,
  provider: EmailProvider,
  baseUrl: string,
): Promise<{ status: NoticeStatus; sent: boolean; reason?: string }> {
  let rendered: ReturnType<typeof renderNewOrderEmail>;
  try {
    const facts = await loadFacts(claim.orderId, baseUrl);
    rendered = renderNewOrderEmail(facts);
  } catch {
    await settle(claim, {
      status: "dead_letter",
      providerMessageId: null,
      failureReason: "The order notice could not be prepared.",
      nextAttemptAt: null,
    });
    return { status: "dead_letter", sent: false, reason: "The order notice could not be prepared." };
  }

  try {
    const result = await provider.send({
      to: claim.recipient,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      idempotencyKey: noticeIdempotencyKey(claim.orderId),
    });
    const messageId = result.messageId.trim();
    if (!messageId) {
      const saved = await settle(claim, {
        status: "uncertain",
        providerMessageId: null,
        failureReason: "The provider did not confirm a message id.",
        nextAttemptAt: null,
      });
      return saved
        ? { status: "uncertain", sent: false, reason: "The provider did not confirm a message id." }
        : { status: "uncertain", sent: false, reason: "The send result could not be recorded." };
    }
    const saved = await settle(claim, {
      status: "sent",
      providerMessageId: messageId,
      failureReason: null,
      nextAttemptAt: null,
    });
    return saved
      ? { status: "sent", sent: true }
      : { status: "uncertain", sent: false, reason: "The send result could not be recorded." };
  } catch (error) {
    const classified = classifyProviderFailure(error);
    if (classified.uncertain) {
      const saved = await settle(claim, {
        status: "uncertain",
        providerMessageId: null,
        failureReason: classified.reason,
        nextAttemptAt: null,
      });
      logger.warn("New order email outcome is uncertain", { orderId: claim.orderId });
      return {
        status: "uncertain",
        sent: false,
        reason: saved ? classified.reason : "The send result could not be recorded.",
      };
    }
    const plan = planKnownFailure(claim.attempts, classified.retryable, new Date());
    const saved = await settle(claim, {
      status: plan.status,
      providerMessageId: null,
      failureReason: classified.reason,
      nextAttemptAt: plan.nextAttemptAt,
    });
    logger.warn("New order email was not sent", { orderId: claim.orderId, reason: classified.reason });
    return saved
      ? { status: plan.status, sent: false, reason: classified.reason }
      : { status: "uncertain", sent: false, reason: "The send result could not be recorded." };
  }
}

async function settle(
  claim: StoredNotice,
  next: {
    status: NoticeStatus;
    providerMessageId: string | null;
    failureReason: string | null;
    nextAttemptAt: Date | null;
  },
): Promise<boolean> {
  if (!claim.claimId) return false;
  const saved = await finishClaim({
    id: claim.id,
    claimId: claim.claimId,
    status: next.status,
    providerMessageId: next.providerMessageId,
    failureReason: next.failureReason,
    nextAttemptAt: next.nextAttemptAt,
  });
  if (!saved) return false;
  try {
    await writeAuditLog({
      entityType: "OrderEmailNotice",
      entityId: claim.id,
      orderId: claim.orderId,
      action: next.status === "sent" ? "email.order_notice_sent" : "email.order_notice_failed",
      actorId: null,
      detail: {
        status: next.status,
        attempts: claim.attempts,
        providerMessageId: next.providerMessageId,
        reason: next.failureReason,
      },
    });
  } catch (error) {
    logger.error("Order notice audit was not recorded", {
      orderId: claim.orderId,
      error: error instanceof Error ? error.name : "unknown",
    });
  }
  return true;
}

async function loadFacts(orderId: string, baseUrl: string): Promise<NewOrderEmailFacts> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      reference: true,
      totalAmount: true,
      currency: true,
      createdAt: true,
      customer: { select: { name: true, email: true, phone: true } },
      items: { select: { name: true } },
      payments: {
        select: { status: true, provider: true, transferAccount: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
        take: 1,
      },
    },
  });
  if (!order) throw new Error("The order notice could not be prepared.");
  const payment = order.payments[0];
  return {
    orderId,
    reference: order.reference,
    customerName: order.customer.name,
    customerEmail: order.customer.email,
    customerPhone: order.customer.phone ?? "",
    packages: order.items.map((item) => item.name),
    amount: order.totalAmount.toString(),
    currency: order.currency,
    createdAt: order.createdAt.toISOString(),
    paymentStatus: payment?.status ?? "UNPAID",
    paymentMethod: payment?.transferAccount?.name ?? payment?.provider ?? "",
    baseUrl,
  };
}
