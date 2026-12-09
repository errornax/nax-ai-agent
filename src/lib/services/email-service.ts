/**
 * Email dispatch.
 *
 * The delivery email is the only place an activation code legitimately
 * appears. Rule: codes must never be exposed in public logs, so the body is
 * never written to the logger, never to the audit log, and never to any
 * metric. The record stores the recipient, the subject, the provider message
 * id, the sent time and how many codes were included — but not the codes.
 */

import { prisma, type Prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { integrations } from "@/config";
import { isDeliveryAuthorizationValid } from "@/lib/workflow/approvals";
import { OrderLockError, withOrderWriteLock } from "@/lib/services/order-write-lock";

/**
 * `sending` is the in-flight claim taken under the order lock. It is not a
 * successful send. A second sender sees it and stops, so the provider is not
 * called twice. A crash while the claim is held leaves the row here rather
 * than returning it to `queued`, which would allow a duplicate send.
 */
export const EMAIL_IN_FLIGHT_STATUS = "sending";

/**
 * The provider accepted the message, or may have accepted it, and the
 * application did not record `sent`. The configured provider has no
 * idempotency key, so this state is never sent again automatically.
 */
export const EMAIL_UNKNOWN_STATUS = "unknown";

/**
 * The email provider interface is `send({ to, subject, body })`. It has no
 * idempotency-key argument, and the application does not call a provider SDK
 * that deduplicates by dispatch id. Delivery is therefore not exactly-once.
 */
export const EMAIL_PROVIDER_SUPPORTS_IDEMPOTENCY = false;

export const EMAIL_STATUSES = [
  "queued",
  "sent",
  "delivered",
  "failed",
  EMAIL_IN_FLIGHT_STATUS,
  EMAIL_UNKNOWN_STATUS,
] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];

export class EmailError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmailError";
  }
}

export interface DispatchInput {
  orderId: string;
  recipient: string;
  subject: string;
  body: string;
  /** How many activation codes the body carries. */
  codeCount?: number;
  /** The employee who prepared the delivery. */
  senderId?: string | null;
}

/**
 * Insert one queued dispatch on a transaction that already holds the order lock.
 *
 * Refuses a second dispatch. Does not transmit the message, and does not
 * write the body to the audit log.
 */
export async function insertQueuedEmail(
  tx: Prisma.TransactionClient,
  input: DispatchInput,
): Promise<{ dispatchId: string }> {
  const codeCount = input.codeCount ?? 0;

  const existing = await tx.emailDispatch.findFirst({
    where: { orderId: input.orderId },
    select: { id: true },
  });

  if (existing) {
    throw new EmailError(
      "A delivery email has already been queued for this order. Duplicate dispatch is refused.",
    );
  }

  const dispatch = await tx.emailDispatch.create({
    data: {
      orderId: input.orderId,
      recipient: input.recipient,
      subject: input.subject,
      body: input.body,
      status: "queued",
      senderId: input.senderId ?? null,
      containsCodes: codeCount > 0,
      codeCount,
    },
  });

  await tx.auditLog.create({
    data: {
      entityType: "EmailDispatch",
      entityId: dispatch.id,
      orderId: input.orderId,
      action: "email.queued",
      actorId: input.senderId ?? null,
      detail: JSON.stringify({
        recipient: input.recipient,
        subject: input.subject,
        codeCount,
      }),
    },
  });

  logger.info("Delivery email queued", {
    dispatchId: dispatch.id,
    orderId: input.orderId,
    codeCount,
  });

  return { dispatchId: dispatch.id };
}

/**
 * Queue a delivery email.
 *
 * The authorisation is re-checked under the order write lock, before any
 * row is written. This function does not transmit the message.
 */
export async function queueEmail(input: DispatchInput): Promise<{ dispatchId: string }> {
  try {
    return await withOrderWriteLock(input.orderId, async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: input.orderId },
        include: { approvals: true },
      });

      if (!order || !isDeliveryAuthorizationValid(order.approvals, order.status)) {
        throw new EmailError("Delivery has not been authorised. The email was not queued.");
      }

      return insertQueuedEmail(tx, input);
    });
  } catch (error) {
    if (error instanceof OrderLockError) {
      throw new EmailError("Delivery has not been authorised. The email was not queued.");
    }
    throw error;
  }
}

function emailAlreadyClaimed(status: string): boolean {
  return (
    status === "sent" ||
    status === "delivered" ||
    status === EMAIL_IN_FLIGHT_STATUS ||
    status === EMAIL_UNKNOWN_STATUS
  );
}

/**
 * Send a queued email.
 *
 * The order row is locked only while the dispatch is claimed and while the
 * outcome is recorded. The provider is called after those transactions commit,
 * so a network call does not hold the row lock. A second sender waits, sees
 * the `sending` claim, and does not call the provider. The message body is
 * not written to the audit log.
 */
export async function sendEmail(
  dispatchId: string,
  provider: { send: (message: { to: string; subject: string; body: string }) => Promise<{ messageId: string }> },
): Promise<{ sent: boolean; messageId?: string; reason?: string }> {
  const located = await prisma.emailDispatch.findUnique({
    where: { id: dispatchId },
    select: { orderId: true },
  });

  if (!located) {
    throw new EmailError("That email dispatch does not exist.");
  }

  let claimed: {
    orderId: string;
    recipient: string;
    subject: string;
    body: string;
    senderId: string | null;
    codeCount: number;
  };

  try {
    claimed = await withOrderWriteLock(located.orderId, async (tx) => {
      const dispatch = await tx.emailDispatch.findUnique({ where: { id: dispatchId } });

      if (!dispatch) {
        throw new EmailError("That email dispatch does not exist.");
      }

      if (dispatch.status === EMAIL_UNKNOWN_STATUS) {
        throw new EmailError("This dispatch has an unknown outcome and was not sent again.");
      }

      if (emailAlreadyClaimed(dispatch.status)) {
        throw new EmailError("This email has already been sent.");
      }

      const order = await tx.order.findUnique({
        where: { id: dispatch.orderId },
        include: { approvals: true },
      });

      if (!order || !isDeliveryAuthorizationValid(order.approvals, order.status)) {
        throw new EmailError("Delivery authorisation is no longer valid. The email was not sent.");
      }

      await tx.emailDispatch.update({
        where: { id: dispatchId },
        data: { status: EMAIL_IN_FLIGHT_STATUS },
      });

      return {
        orderId: dispatch.orderId,
        recipient: dispatch.recipient,
        subject: dispatch.subject,
        body: dispatch.body,
        senderId: dispatch.senderId,
        codeCount: dispatch.codeCount,
      };
    });
  } catch (error) {
    if (error instanceof OrderLockError) {
      throw new EmailError("That email dispatch does not exist.");
    }
    throw error;
  }

  const allowed = await withOrderWriteLock(claimed.orderId, async (tx) => {
    const dispatch = await tx.emailDispatch.findUnique({ where: { id: dispatchId } });
    if (!dispatch || dispatch.status !== EMAIL_IN_FLIGHT_STATUS) {
      throw new EmailError("This email has already been sent.");
    }

    const order = await tx.order.findUnique({
      where: { id: claimed.orderId },
      include: { approvals: true },
    });

    if (!order || !isDeliveryAuthorizationValid(order.approvals, order.status)) {
      await tx.emailDispatch.updateMany({
        where: { id: dispatchId, status: EMAIL_IN_FLIGHT_STATUS },
        data: {
          status: "failed",
          deliveryStatus: "failed",
          failureReason: "Delivery authorisation is no longer valid. The email was not sent.",
        },
      });
      await tx.auditLog.create({
        data: {
          entityType: "EmailDispatch",
          entityId: dispatchId,
          orderId: claimed.orderId,
          action: "email.failed",
          actorId: claimed.senderId,
          detail: JSON.stringify({
            reason: "Delivery authorisation is no longer valid. The email was not sent.",
            codeCount: claimed.codeCount,
          }),
        },
      });
      return false;
    }

    return true;
  });

  if (!allowed) {
    return {
      sent: false,
      reason: "Delivery authorisation is no longer valid. The email was not sent.",
    };
  }

  let result: { messageId: string };
  try {
    result = await provider.send({
      to: claimed.recipient,
      subject: claimed.subject,
      body: claimed.body,
    });
    if (!result.messageId || result.messageId.trim().length === 0) {
      await recordUnknownOutcome(claimed.orderId, dispatchId, claimed.senderId, claimed.codeCount);
      return {
        sent: false,
        reason: "The provider outcome is unknown. The message was not sent again.",
      };
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : "The email could not be sent.";
    await withOrderWriteLock(claimed.orderId, async (tx) => {
      const updated = await tx.emailDispatch.updateMany({
        where: { id: dispatchId, status: EMAIL_IN_FLIGHT_STATUS },
        data: {
          status: "failed",
          deliveryStatus: "failed",
          failureReason: reason,
        },
      });
      if (updated.count !== 1) return;

      await tx.auditLog.create({
        data: {
          entityType: "EmailDispatch",
          entityId: dispatchId,
          orderId: claimed.orderId,
          action: "email.failed",
          actorId: claimed.senderId,
          detail: JSON.stringify({ reason, codeCount: claimed.codeCount }),
        },
      });
    });

    logger.error("Delivery email failed", { dispatchId, orderId: claimed.orderId });
    return { sent: false, reason };
  }

  await withOrderWriteLock(claimed.orderId, async (tx) => {
    const updated = await tx.emailDispatch.updateMany({
      where: { id: dispatchId, status: EMAIL_IN_FLIGHT_STATUS },
      data: {
        status: "sent",
        sentAt: new Date(),
        providerMessageId: result.messageId,
        deliveryStatus: "sent",
        failureReason: null,
      },
    });
    if (updated.count !== 1) return;

    await tx.auditLog.create({
      data: {
        entityType: "EmailDispatch",
        entityId: dispatchId,
        orderId: claimed.orderId,
        action: "email.sent",
        actorId: claimed.senderId,
        detail: JSON.stringify({
          providerMessageId: result.messageId,
          codeCount: claimed.codeCount,
        }),
      },
    });
  });

  logger.info("Delivery email sent", {
    dispatchId,
    orderId: claimed.orderId,
    codeCount: claimed.codeCount,
  });

  return { sent: true, messageId: result.messageId };
}

/**
 * Classify a dispatch left in `sending`.
 *
 * A crash can happen before the provider is called or after it accepts the
 * message. Those two cases cannot be told apart, and the provider cannot
 * deduplicate a retry. Recovery records `unknown` and does not send.
 * `queued` and `failed` are left unchanged. `failed` means the provider
 * rejected the attempt before acceptance, so a later explicit send may retry it.
 */
export async function listInFlightDispatches(): Promise<
  Array<{
    id: string;
    orderId: string;
    orderReference: string;
    status: string;
    codeCount: number;
    createdAt: Date;
  }>
> {
  const rows = await prisma.emailDispatch.findMany({
    where: { status: EMAIL_IN_FLIGHT_STATUS },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      orderId: true,
      status: true,
      codeCount: true,
      createdAt: true,
      order: { select: { reference: true } },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    orderId: row.orderId,
    orderReference: row.order.reference,
    status: row.status,
    codeCount: row.codeCount,
    createdAt: row.createdAt,
  }));
}

export async function recoverInFlightDispatch(
  dispatchId: string,
  actorId?: string | null,
): Promise<{ status: string; changed: boolean }> {
  const located = await prisma.emailDispatch.findUnique({
    where: { id: dispatchId },
    select: { orderId: true },
  });
  if (!located) throw new EmailError("That email dispatch does not exist.");

  try {
    return await withOrderWriteLock(located.orderId, async (tx) => {
      const dispatch = await tx.emailDispatch.findUnique({ where: { id: dispatchId } });
      if (!dispatch) throw new EmailError("That email dispatch does not exist.");
      if (dispatch.status !== EMAIL_IN_FLIGHT_STATUS) {
        return { status: dispatch.status, changed: false };
      }

      const order = await tx.order.findUnique({
        where: { id: dispatch.orderId },
        include: { approvals: true },
      });
      const authorized = Boolean(
        order && isDeliveryAuthorizationValid(order.approvals, order.status),
      );
      await recordUnknownOutcome(
        dispatch.orderId,
        dispatchId,
        actorId ?? dispatch.senderId,
        dispatch.codeCount,
        tx,
        authorized,
      );
      return { status: EMAIL_UNKNOWN_STATUS, changed: true };
    });
  } catch (error) {
    if (error instanceof OrderLockError) {
      throw new EmailError("That email dispatch does not exist.");
    }
    throw error;
  }
}

async function recordUnknownOutcome(
  orderId: string,
  dispatchId: string,
  senderId: string | null,
  codeCount: number,
  existingTx?: Prisma.TransactionClient,
  authorized = false,
): Promise<void> {
  const write = async (tx: Prisma.TransactionClient) => {
    const updated = await tx.emailDispatch.updateMany({
      where: { id: dispatchId, status: EMAIL_IN_FLIGHT_STATUS },
      data: {
        status: EMAIL_UNKNOWN_STATUS,
        failureReason: "The provider outcome is unknown. The message was not sent again.",
      },
    });
    if (updated.count !== 1) return;
    await tx.auditLog.create({
      data: {
        entityType: "EmailDispatch",
        entityId: dispatchId,
        orderId,
        action: "email.outcome_unknown",
        actorId: senderId,
        detail: JSON.stringify({ authorized, codeCount }),
      },
    });
  };

  if (existingTx) {
    await write(existingTx);
    return;
  }
  await withOrderWriteLock(orderId, write);
}

/**
 * Whether the email integration is ready to send.
 */
export function isEmailConfigured(): boolean {
  return integrations.email.configured;
}

/**
 * The dispatch records for an order, without their bodies.
 *
 * The bodies may contain activation codes, so they are never returned by a
 * listing endpoint.
 */
export async function listDispatches(orderId: string) {
  const rows = await prisma.emailDispatch.findMany({
    where: { orderId },
    select: {
      id: true,
      recipient: true,
      subject: true,
      status: true,
      deliveryStatus: true,
      sentAt: true,
      providerMessageId: true,
      failureReason: true,
      codeCount: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return rows;
}
