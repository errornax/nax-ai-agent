/**
 * Agent-to-agent messaging.
 *
 * The employees talk to each other. A message is a real record: it has a
 * sender, a recipient, a body and a timestamp, and it appears in the office
 * and on the agents screen.
 *
 * Rule 13 applies here in the strongest sense: a message may only be sent
 * by an agent that actually ran. The messaging service never invents a
 * conversation, and there is no "simulated chatter" path — the agents screen
 * shows exactly the messages in the database, which are exactly the messages
 * that were sent.
 */

import { employeeDisplayName } from "@/lib/employees/display-name";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";

export const MESSAGE_KINDS = ["note", "request", "response", "handoff", "alert"] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

export class MessagingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MessagingError";
  }
}

export interface SendMessageInput {
  senderId: string;
  recipientId?: string | null;
  /** "broadcast" sends to every other employee. */
  recipientKind?: "direct" | "broadcast";
  body: string;
  kind?: MessageKind;
  orderId?: string | null;
}

/**
 * Send a message from one employee to another.
 */
export async function sendMessage(input: SendMessageInput) {
  if (!input.body.trim()) {
    throw new MessagingError("A message needs a body.");
  }

  const sender = await prisma.employee.findUnique({
    where: { id: input.senderId },
      select: { id: true, name: true, role: true },
  });

  if (!sender) {
    throw new MessagingError("The sender was not found.");
  }

  const recipientKind = input.recipientKind ?? "direct";

  if (recipientKind === "direct") {
    if (!input.recipientId) {
      throw new MessagingError("A direct message needs a recipient.");
    }

    const recipient = await prisma.employee.findUnique({
      where: { id: input.recipientId },
      select: { id: true },
    });

    if (!recipient) {
      throw new MessagingError("The recipient was not found.");
    }

    if (recipient.id === sender.id) {
      throw new MessagingError("An employee cannot send a message to themselves.");
    }
  }

  const message = await prisma.agentMessage.create({
    data: {
      senderId: input.senderId,
      recipientId: recipientKind === "broadcast" ? null : (input.recipientId ?? null),
      recipientKind,
      body: input.body.trim(),
      kind: input.kind ?? "note",
      orderId: input.orderId ?? null,
    },
  });

  await writeAuditLog({
    entityType: "AgentMessage",
    entityId: message.id,
    orderId: input.orderId ?? null,
    action: "agent.message_sent",
    actorId: input.senderId,
    detail: {
      sender: employeeDisplayName(sender.role, "en", sender.name),
      recipientKind,
      kind: message.kind,
      length: message.body.length,
    },
  });

  return message;
}

/**
 * The conversation, most recent first.
 *
 * A direct message thread contains the messages between the two employees.
 * A broadcast appears in every employee's thread.
 */
export async function conversation(employeeId: string, limit = 50) {
  const messages = await prisma.agentMessage.findMany({
    where: {
      OR: [
        { senderId: employeeId },
        { recipientId: employeeId },
        { recipientKind: "broadcast" },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      sender: { select: { id: true, name: true, role: true } },
      recipient: { select: { id: true, name: true, role: true } },
      order: { select: { id: true, reference: true } },
    },
  });

  return messages;
}

/**
 * Every message, for the agents screen.
 */
export async function listMessages(limit = 100) {
  return prisma.agentMessage.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      sender: { select: { id: true, name: true, role: true } },
      recipient: { select: { id: true, name: true, role: true } },
      order: { select: { id: true, reference: true } },
    },
  });
}

/**
 * Mark a message as read.
 */
export async function markMessageRead(messageId: string, employeeId: string) {
  const message = await prisma.agentMessage.findUnique({ where: { id: messageId } });

  if (!message) {
    throw new MessagingError("The message was not found.");
  }

  if (message.recipientId !== employeeId) {
    throw new MessagingError("That message was not addressed to this employee.");
  }

  if (message.readAt) {
    return message;
  }

  return prisma.agentMessage.update({
    where: { id: messageId },
    data: { readAt: new Date() },
  });
}
