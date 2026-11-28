/**
 * Email dispatch.
 *
 * The delivery email is the only place an activation code legitimately
 * appears. Rule: codes must never be exposed in public logs, so the body is
 * never written to the logger, never to the audit log, and never to any
 * metric. The record stores the recipient, the subject, the provider message
 * id, the sent time and how many codes were included — but not the codes.
 */

import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { integrations } from "@/config";

export const EMAIL_STATUSES = ["queued", "sent", "delivered", "failed"] as const;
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
 * Queue a delivery email.
 *
 * The email is recorded first, so a failure to send is still auditable.
 */
export async function queueEmail(input: DispatchInput): Promise<{ dispatchId: string }> {
  const codeCount = input.codeCount ?? 0;

  const dispatch = await prisma.emailDispatch.create({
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

  await writeAuditLog({
    entityType: "EmailDispatch",
    entityId: dispatch.id,
    orderId: input.orderId,
    action: "email.queued",
    actorId: input.senderId ?? null,
    // The body is deliberately omitted: it may carry activation codes.
    detail: { recipient: input.recipient, subject: input.subject, codeCount },
  });

  logger.info("Delivery email queued", {
    dispatchId: dispatch.id,
    orderId: input.orderId,
    codeCount,
  });

  return { dispatchId: dispatch.id };
}

/**
 * Send a queued email.
 *
 * Without an email integration configured, the email stays queued and the
 * caller is told plainly. The system never pretends a message was sent.
 */
export async function sendEmail(
  dispatchId: string,
  provider: { send: (message: { to: string; subject: string; body: string }) => Promise<{ messageId: string }> },
): Promise<{ sent: boolean; messageId?: string; reason?: string }> {
  const dispatch = await prisma.emailDispatch.findUnique({ where: { id: dispatchId } });

  if (!dispatch) {
    throw new EmailError("That email dispatch does not exist.");
  }

  if (dispatch.status === "sent" || dispatch.status === "delivered") {
    throw new EmailError("This email has already been sent.");
  }

  try {
    const result = await provider.send({
      to: dispatch.recipient,
      subject: dispatch.subject,
      body: dispatch.body,
    });

    await prisma.emailDispatch.update({
      where: { id: dispatchId },
      data: {
        status: "sent",
        sentAt: new Date(),
        providerMessageId: result.messageId,
        deliveryStatus: "sent",
        failureReason: null,
      },
    });

    await writeAuditLog({
      entityType: "EmailDispatch",
      entityId: dispatchId,
      orderId: dispatch.orderId,
      action: "email.sent",
      detail: { providerMessageId: result.messageId, codeCount: dispatch.codeCount },
    });

    logger.info("Delivery email sent", {
      dispatchId,
      orderId: dispatch.orderId,
      codeCount: dispatch.codeCount,
    });

    return { sent: true, messageId: result.messageId };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "The email could not be sent.";

    await prisma.emailDispatch.update({
      where: { id: dispatchId },
      data: {
        status: "failed",
        deliveryStatus: "failed",
        failureReason: reason,
      },
    });

    await writeAuditLog({
      entityType: "EmailDispatch",
      entityId: dispatchId,
      orderId: dispatch.orderId,
      action: "email.failed",
      detail: { reason, codeCount: dispatch.codeCount },
    });

    logger.error("Delivery email failed", { dispatchId, orderId: dispatch.orderId });

    return { sent: false, reason };
  }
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
