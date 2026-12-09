/**
 * Administrator notifications.
 *
 * The administrator must be told when something needs a decision. The
 * notifier records the notification in the database and, when an email
 * integration is configured, sends it.
 *
 * Rule 8 note: a notification about a payment never contains activation
 * codes, and the notification body is written to the database — which is why
 * the code-carrying delivery email is handled separately in M13.
 */

import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { appConfig, integrations } from "@/config";

/**
 * The situations that require the administrator to be notified.
 * These map to the milestone brief exactly.
 */
export const NOTIFICATION_EVENTS = [
  "order_placed",
  "payment_reported",
  "transaction_matched",
  "payment_mismatch",
  "manual_review_required",
  "admin_approval_required",
] as const;

export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];

export const NOTIFICATION_TITLES: Record<NotificationEvent, string> = {
  order_placed: "A new subscription order is waiting",
  payment_reported: "A customer reported a payment transfer",
  transaction_matched: "A bank transaction was matched to an order",
  payment_mismatch: "A payment amount does not match the order",
  manual_review_required: "A transaction needs manual review",
  admin_approval_required: "An order is awaiting your approval",
};

export interface NotifyInput {
  event: NotificationEvent;
  orderId?: string | null;
  entityId?: string | null;
  summary: string;
  detail?: Record<string, unknown>;
}

export interface NotificationRecord {
  id: string;
  event: NotificationEvent;
  title: string;
  summary: string;
  orderId: string | null;
  read: boolean;
  createdAt: Date;
}

/**
 * Raise a notification for the administrator.
 *
 * Returns the stored notification. Delivery by email is attempted only when
 * an email integration is configured; otherwise the notification stays in the
 * in-app centre, which is always available.
 */
export async function notifyAdministrator(
  input: NotifyInput,
): Promise<NotificationRecord> {
  if (!(NOTIFICATION_EVENTS as readonly string[]).includes(input.event)) {
    throw new Error(`Unknown notification event "${input.event}".`);
  }

  const notification = await prisma.notification.create({
    data: {
      event: input.event,
      title: NOTIFICATION_TITLES[input.event],
      summary: input.summary,
      detail: JSON.stringify(input.detail ?? {}),
      orderId: input.orderId ?? null,
      entityId: input.entityId ?? null,
      recipient: appConfig.administratorEmail,
    },
  });

  logger.info("Administrator notification raised", {
    event: input.event,
    orderId: input.orderId ?? null,
  });

  // Email is best-effort. A failure to send must never undo the in-app
  // notification, and must never be reported as a successful send.
  const emailResult = await sendAdministratorEmail(notification);
  if (emailResult && !emailResult.sent) {
    logger.warn("Administrator notification email could not be sent", {
      event: input.event,
      reason: emailResult.reason,
    });
  }

  return {
    id: notification.id,
    event: notification.event as NotificationEvent,
    title: notification.title,
    summary: notification.summary,
    orderId: notification.orderId,
    read: notification.read,
    createdAt: notification.createdAt,
  };
}

async function sendAdministratorEmail(
  notification: { title: string; summary: string; orderId: string | null },
): Promise<{ sent: boolean; reason?: string }> {
  if (!integrations.email.configured) {
    return { sent: false, reason: "No email integration is configured." };
  }

  // The email integration is wired up in M13. Until then, the notification
  // is recorded and surfaced in the console rather than silently dropped.
  return { sent: false, reason: "Email delivery is not yet connected." };
}

/** The notifications that have not been read yet. */
export async function listUnreadNotifications(limit = 20): Promise<NotificationRecord[]> {
  const rows = await prisma.notification.findMany({
    where: { read: false },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return rows.map((row) => ({
    id: row.id,
    event: row.event as NotificationEvent,
    title: row.title,
    summary: row.summary,
    orderId: row.orderId,
    read: row.read,
    createdAt: row.createdAt,
  }));
}

/** Mark a notification as read. */
export async function markNotificationRead(id: string): Promise<void> {
  await prisma.notification.update({ where: { id }, data: { read: true } });
}
