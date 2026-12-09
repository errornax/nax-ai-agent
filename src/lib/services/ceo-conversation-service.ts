/**
 * Private conversations between the company owner and the CEO employee.
 *
 * Ownership is the authenticated user id after it matches OWNER_USER_ID.
 * Fields named ownerUserId or employeeId on an input object are ignored.
 */

import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { resolveOwner } from "@/lib/owner/identity";

/** The seeded CEO employee. The participant is this record, not a caller-supplied id. */
export const CEO_EMPLOYEE_ID = "emp-ceo";

export const CONVERSATION_AUTHOR_KINDS = ["owner", "agent"] as const;
export type ConversationAuthorKind = (typeof CONVERSATION_AUTHOR_KINDS)[number];

export const CONVERSATION_EXECUTION_MODES = ["demo", "live"] as const;
export type ConversationExecutionMode = (typeof CONVERSATION_EXECUTION_MODES)[number];

export const CONVERSATION_EXECUTION_STATUSES = ["succeeded", "failed", "timed_out"] as const;
export type ConversationExecutionStatus = (typeof CONVERSATION_EXECUTION_STATUSES)[number];

export const MAX_CONVERSATION_TITLE_LENGTH = 120;
export const MAX_CONVERSATION_BODY_LENGTH = 8_000;

export class ConversationError extends Error {
  readonly code: "not_found" | "invalid" | "unavailable";

  constructor(code: "not_found" | "invalid" | "unavailable", message: string) {
    super(message);
    this.name = "ConversationError";
    this.code = code;
  }
}

export interface CreateConversationInput {
  title?: string | null;
  /** Present only so a forged value can be ignored. */
  ownerUserId?: string | null;
  /** Present only so a forged value can be ignored. */
  employeeId?: string | null;
}

export interface AppendConversationMessageInput {
  authorKind: string;
  body: string;
  ownerUserId?: string | null;
  employeeId?: string | null;
  executionMode?: string | null;
  provider?: string | null;
  model?: string | null;
  providerContacted?: boolean;
  executionStatus?: string | null;
}

async function requireCeoEmployee(): Promise<{ id: string }> {
  const employee = await prisma.employee.findUnique({
    where: { id: CEO_EMPLOYEE_ID },
    select: { id: true, role: true },
  });

  if (!employee || employee.role !== "ceo") {
    throw new ConversationError("unavailable", "The CEO employee participant is not available.");
  }

  return { id: employee.id };
}

function optionalTitle(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const title = value.trim();
  if (title.length === 0) return null;
  if (title.length > MAX_CONVERSATION_TITLE_LENGTH) {
    throw new ConversationError("invalid", "The conversation title is too long.");
  }
  return title;
}

function requireBody(value: string): string {
  const body = value.trim();
  if (body.length === 0) {
    throw new ConversationError("invalid", "A message needs a body.");
  }
  if (body.length > MAX_CONVERSATION_BODY_LENGTH) {
    throw new ConversationError("invalid", "The message is too long.");
  }
  return body;
}

function isAuthorKind(value: string): value is ConversationAuthorKind {
  return (CONVERSATION_AUTHOR_KINDS as readonly string[]).includes(value);
}

function isExecutionMode(value: string | null | undefined): value is ConversationExecutionMode {
  return typeof value === "string" && (CONVERSATION_EXECUTION_MODES as readonly string[]).includes(value);
}

function isExecutionStatus(value: string | null | undefined): value is ConversationExecutionStatus {
  return (
    typeof value === "string" &&
    (CONVERSATION_EXECUTION_STATUSES as readonly string[]).includes(value)
  );
}

function optionalLabel(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const label = value.trim();
  return label.length > 0 ? label : null;
}

/**
 * Open a conversation for the authenticated owner.
 */
export async function createOwnerConversation(
  authenticatedUserId: string,
  input: CreateConversationInput = {},
) {
  const owner = await resolveOwner(authenticatedUserId);
  const employee = await requireCeoEmployee();
  const title = optionalTitle(input.title);

  const conversation = await prisma.conversation.create({
    data: {
      ownerUserId: owner.userId,
      employeeId: employee.id,
      title,
    },
  });

  await writeAuditLog({
    entityType: "Conversation",
    entityId: conversation.id,
    action: "conversation.created",
    detail: {
      ownerUserId: owner.userId,
      employeeId: employee.id,
      titleLength: title?.length ?? 0,
    },
  });

  return conversation;
}

/**
 * The authenticated owner's conversations, newest first.
 */
export async function listOwnerConversations(authenticatedUserId: string) {
  const owner = await resolveOwner(authenticatedUserId);

  return prisma.conversation.findMany({
    where: { ownerUserId: owner.userId },
    orderBy: { updatedAt: "desc" },
  });
}

/**
 * One conversation, including its messages, when the authenticated user owns it.
 */
export async function getOwnerConversation(authenticatedUserId: string, conversationId: string) {
  const owner = await resolveOwner(authenticatedUserId);
  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, ownerUserId: owner.userId },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });

  if (!conversation) {
    throw new ConversationError("not_found", "The conversation was not found.");
  }

  return conversation;
}

/**
 * Append a turn to a conversation the authenticated owner owns.
 *
 * An owner turn stores no execution metadata. An agent turn must name a
 * known execution mode and status. The body is stored and is not written
 * to the audit log.
 */
export async function appendOwnerConversationMessage(
  authenticatedUserId: string,
  conversationId: string,
  input: AppendConversationMessageInput,
) {
  const owner = await resolveOwner(authenticatedUserId);
  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, ownerUserId: owner.userId },
    select: { id: true },
  });

  if (!conversation) {
    throw new ConversationError("not_found", "The conversation was not found.");
  }

  if (!isAuthorKind(input.authorKind)) {
    throw new ConversationError("invalid", "The message author is not recognised.");
  }

  const body = requireBody(input.body);
  const execution =
    input.authorKind === "agent"
      ? agentExecution(input)
      : {
          executionMode: null,
          provider: null,
          model: null,
          providerContacted: false,
          executionStatus: null,
        };

  const message = await prisma.conversationMessage.create({
    data: {
      conversationId: conversation.id,
      authorKind: input.authorKind,
      body,
      executionMode: execution.executionMode,
      provider: execution.provider,
      model: execution.model,
      providerContacted: execution.providerContacted,
      executionStatus: execution.executionStatus,
    },
  });

  await writeAuditLog({
    entityType: "Conversation",
    entityId: conversation.id,
    action: "conversation.message_recorded",
    detail: {
      ownerUserId: owner.userId,
      authorKind: input.authorKind,
      bodyLength: body.length,
      executionMode: execution.executionMode,
      executionStatus: execution.executionStatus,
      providerContacted: execution.providerContacted,
    },
  });

  return message;
}

function agentExecution(input: AppendConversationMessageInput) {
  if (!isExecutionMode(input.executionMode) || !isExecutionStatus(input.executionStatus)) {
    throw new ConversationError("invalid", "An agent message needs an execution result.");
  }

  return {
    executionMode: input.executionMode,
    provider: optionalLabel(input.provider),
    model: optionalLabel(input.model),
    providerContacted: input.providerContacted === true,
    executionStatus: input.executionStatus,
  };
}
