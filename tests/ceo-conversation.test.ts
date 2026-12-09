/**
 * Owner identity and CEO conversation isolation.
 *
 * No provider is contacted. The configured owner is a User.id, not a role.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { OwnerIdentityError } from "@/lib/owner/identity";
import {
  CEO_EMPLOYEE_ID,
  ConversationError,
  appendOwnerConversationMessage,
  createOwnerConversation,
  getOwnerConversation,
  listOwnerConversations,
} from "@/lib/services/ceo-conversation-service";
import { sendMessage } from "@/lib/services/messaging-service";
import { TEST_ADMIN_EMAIL } from "../scripts/test-fixtures";

const originalOwnerEnv = process.env.OWNER_USER_ID;
const createdConversationIds: string[] = [];
const createdAgentMessageIds: string[] = [];
let otherUserId: string | null = null;

async function ownerUser() {
  const user = await prisma.user.findUnique({ where: { email: TEST_ADMIN_EMAIL } });
  if (!user) throw new Error("The isolated test database has no test administrator.");
  return user;
}

async function withOwnerEnv(value: string | undefined, run: () => Promise<void>) {
  const previous = process.env.OWNER_USER_ID;
  if (value === undefined) delete process.env.OWNER_USER_ID;
  else process.env.OWNER_USER_ID = value;
  try {
    await run();
  } finally {
    if (previous === undefined) delete process.env.OWNER_USER_ID;
    else process.env.OWNER_USER_ID = previous;
  }
}

describe("company owner conversations", () => {
  beforeAll(async () => {
    const owner = await ownerUser();
    const role = await prisma.role.findUnique({ where: { name: "SUPER_ADMIN" } });
    if (!role) throw new Error("The isolated test database has no SUPER_ADMIN role.");

    const other = await prisma.user.create({
      data: {
        email: "other-admin@test.invalid",
        name: "Other Administrator",
        passwordHash: "not-used-for-login",
        roleId: role.id,
      },
    });
    otherUserId = other.id;
    process.env.OWNER_USER_ID = owner.id;
  });

  afterAll(async () => {
    if (createdAgentMessageIds.length > 0) {
      await prisma.agentMessage.deleteMany({ where: { id: { in: createdAgentMessageIds } } });
    }
    if (createdConversationIds.length > 0) {
      await prisma.conversation.deleteMany({ where: { id: { in: createdConversationIds } } });
    }
    if (otherUserId) {
      await prisma.user.deleteMany({ where: { id: otherUserId } });
    }
    if (originalOwnerEnv === undefined) delete process.env.OWNER_USER_ID;
    else process.env.OWNER_USER_ID = originalOwnerEnv;
    await prisma.$disconnect();
  });

  it("lets the configured owner create and read only their own conversations", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("no network"));
    const owner = await ownerUser();
    const conversation = await createOwnerConversation(owner.id, {
      title: "Morning brief",
      ownerUserId: otherUserId,
      employeeId: "emp-finance",
    });
    createdConversationIds.push(conversation.id);

    expect(conversation.ownerUserId).toBe(owner.id);
    expect(conversation.employeeId).toBe(CEO_EMPLOYEE_ID);

    const listed = await listOwnerConversations(owner.id);
    expect(listed.some((row) => row.id === conversation.id)).toBe(true);

    const loaded = await getOwnerConversation(owner.id, conversation.id);
    expect(loaded.ownerUserId).toBe(owner.id);
    expect(loaded.messages).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("refuses a second SUPER_ADMIN", async () => {
    const owner = await ownerUser();
    const conversation = await createOwnerConversation(owner.id, { title: "Owner only" });
    createdConversationIds.push(conversation.id);

    await expect(listOwnerConversations(otherUserId!)).rejects.toMatchObject({
      name: "OwnerIdentityError",
      code: "denied",
    });
    await expect(getOwnerConversation(otherUserId!, conversation.id)).rejects.toBeInstanceOf(
      OwnerIdentityError,
    );
    await expect(createOwnerConversation(otherUserId!, { title: "Stolen" })).rejects.toMatchObject({
      code: "denied",
    });
  });

  it("fails closed when the owner configuration is missing or ambiguous", async () => {
    const owner = await ownerUser();

    await withOwnerEnv(undefined, async () => {
      await expect(listOwnerConversations(owner.id)).rejects.toMatchObject({ code: "missing" });
    });
    await withOwnerEnv("   ", async () => {
      await expect(listOwnerConversations(owner.id)).rejects.toMatchObject({ code: "missing" });
    });
    await withOwnerEnv(`${owner.id}, ${otherUserId}`, async () => {
      await expect(listOwnerConversations(owner.id)).rejects.toMatchObject({ code: "ambiguous" });
    });
    await withOwnerEnv("missing-owner-user", async () => {
      await expect(listOwnerConversations("missing-owner-user")).rejects.toMatchObject({
        code: "missing",
      });
    });
  });

  it("does not reveal a conversation owned by someone else", async () => {
    const owner = await ownerUser();
    const foreign = await prisma.conversation.create({
      data: {
        ownerUserId: otherUserId!,
        employeeId: CEO_EMPLOYEE_ID,
        title: "Another owner",
      },
    });
    createdConversationIds.push(foreign.id);

    await expect(getOwnerConversation(owner.id, foreign.id)).rejects.toMatchObject({
      name: "ConversationError",
      code: "not_found",
    });
    const listed = await listOwnerConversations(owner.id);
    expect(listed.some((row) => row.id === foreign.id)).toBe(false);
  });

  it("rejects an empty message and keeps the body out of the audit log", async () => {
    const owner = await ownerUser();
    const conversation = await createOwnerConversation(owner.id, { title: "Notes" });
    createdConversationIds.push(conversation.id);

    await expect(
      appendOwnerConversationMessage(owner.id, conversation.id, {
        authorKind: "owner",
        body: "   ",
        ownerUserId: otherUserId,
      }),
    ).rejects.toBeInstanceOf(ConversationError);

    const message = await appendOwnerConversationMessage(owner.id, conversation.id, {
      authorKind: "owner",
      body: "Review the queue.",
      ownerUserId: otherUserId,
    });
    expect(message.body).toBe("Review the queue.");
    expect(message.executionMode).toBeNull();
    expect(message.providerContacted).toBe(false);

    const audit = await prisma.auditLog.findFirst({
      where: { entityId: conversation.id, action: "conversation.message_recorded" },
    });
    expect(audit?.detail).not.toContain("Review the queue.");
    expect(audit?.detail).toContain("\"bodyLength\":17");
  });

  it("leaves AgentMessage behaviour unchanged", async () => {
    const sender = await prisma.employee.findFirst({ where: { role: "finance" } });
    const recipient = await prisma.employee.findFirst({ where: { role: "purchasing" } });
    expect(sender).not.toBeNull();
    expect(recipient).not.toBeNull();

    const before = await prisma.agentMessage.count();
    const message = await sendMessage({
      senderId: sender!.id,
      recipientId: recipient!.id,
      body: "Existing employee note",
      kind: "note",
    });
    createdAgentMessageIds.push(message.id);

    expect(message.senderId).toBe(sender!.id);
    expect(message.recipientId).toBe(recipient!.id);
    expect(await prisma.agentMessage.count()).toBe(before + 1);

    const owner = await ownerUser();
    const conversation = await createOwnerConversation(owner.id, { title: "Separate" });
    createdConversationIds.push(conversation.id);
    await appendOwnerConversationMessage(owner.id, conversation.id, {
      authorKind: "agent",
      body: "Advisory only.",
      executionMode: "demo",
      executionStatus: "succeeded",
      provider: "local",
      providerContacted: false,
    });

    expect(await prisma.agentMessage.count()).toBe(before + 1);
    const feed = await prisma.agentMessage.findMany({ where: { body: "Advisory only." } });
    expect(feed).toEqual([]);
  });
});
