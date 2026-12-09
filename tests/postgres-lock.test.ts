import { beforeEach, describe, expect, it, vi } from "vitest";

interface ApprovalRow {
  id: string;
  orderId: string;
  stage: string;
  status: string;
  actorId: string | null;
}

interface OrderRow {
  id: string;
  status: string;
  reference: string;
  approvals: Array<{ stage: string; status: string; actorId: string | null }>;
  customer: { name: string; email: string };
  items: Array<{ name: string }>;
  codes: Array<{ code: string; status: string }>;
  purchase: { status: string } | null;
  storefrontItems: Array<{ deliveryInstructions: string | null }>;
  inspections: Array<{ status: string }>;
}

interface PaymentRow {
  id: string;
  orderId: string;
  status: string;
  amount: string;
  currency: string;
  createdAt: Date;
}

interface DeliveryRow {
  id: string;
  orderId: string;
  status: string;
  recipient: string;
}

interface DispatchRow {
  id: string;
  orderId: string;
  status: string;
  recipient: string;
  subject: string;
  body: string;
  senderId: string | null;
  codeCount: number;
  providerMessageId: string | null;
  failureReason: string | null;
  deliveryStatus: string | null;
  sentAt: Date | null;
}

interface AuditRow {
  id: string;
  entityType: string;
  entityId: string;
  orderId: string | null;
  action: string;
  actorId: string | null;
  detail: string;
  createdAt: Date;
}

interface MemoryState {
  orders: OrderRow[];
  approvals: ApprovalRow[];
  payments: PaymentRow[];
  deliveries: DeliveryRow[];
  dispatches: DispatchRow[];
  audits: AuditRow[];
}

const memory = vi.hoisted(() => {
  const box: {
    state: MemoryState;
    failAudit: boolean;
    depth: number;
    sql: string[];
    sequence: number;
    onOrderRead: (() => void) | null;
  } = {
    state: { orders: [], approvals: [], payments: [], deliveries: [], dispatches: [], audits: [] },
    failAudit: false,
    depth: 0,
    sql: [],
    sequence: 0,
    onOrderRead: null,
  };

  const tails = new Map<string, Promise<void>>();

  function acquire(orderId: string): Promise<() => void> {
    const previous = tails.get(orderId) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    tails.set(
      orderId,
      previous.then(() => gate),
    );
    return previous.then(() => release);
  }

  function nextId(prefix: string): string {
    box.sequence += 1;
    return `${prefix}-${box.sequence}`;
  }

  function models() {
    return {
      order: {
        async findUnique(args: { where: { id: string } }) {
          box.onOrderRead?.();
          return box.state.orders.find((order) => order.id === args.where.id) ?? null;
        },
        async update(args: { where: { id: string }; data: Partial<OrderRow> }) {
          const order = box.state.orders.find((row) => row.id === args.where.id);
          if (!order) throw new Error("missing order");
          Object.assign(order, args.data);
          return order;
        },
      },
      approval: {
        async create(args: { data: Omit<ApprovalRow, "id"> & { decisionNote?: string | null; decidedAt?: Date } }) {
          const row: ApprovalRow = {
            id: nextId("apr"),
            orderId: args.data.orderId,
            stage: args.data.stage,
            status: args.data.status,
            actorId: args.data.actorId,
          };
          box.state.approvals.push(row);
          const order = box.state.orders.find((item) => item.id === row.orderId);
          order?.approvals.push({ stage: row.stage, status: row.status, actorId: row.actorId });
          return row;
        },
      },
      payment: {
        async findFirst(args: { where: { orderId: string } }) {
          const rows = box.state.payments.filter((payment) => payment.orderId === args.where.orderId);
          return rows.at(-1) ?? null;
        },
        async update(args: { where: { id: string }; data: Partial<PaymentRow> }) {
          const payment = box.state.payments.find((row) => row.id === args.where.id);
          if (!payment) throw new Error("missing payment");
          Object.assign(payment, args.data);
          return payment;
        },
      },
      delivery: {
        async findFirst(args: { where: { orderId: string; status?: { in: string[] } } }) {
          return (
            box.state.deliveries.find(
              (delivery) =>
                delivery.orderId === args.where.orderId &&
                (args.where.status == null || args.where.status.in.includes(delivery.status)),
            ) ?? null
          );
        },
        async create(args: { data: Omit<DeliveryRow, "id"> & Record<string, unknown> }) {
          const row: DeliveryRow = {
            id: nextId("del"),
            orderId: args.data.orderId,
            status: args.data.status,
            recipient: args.data.recipient,
          };
          box.state.deliveries.push(row);
          return row;
        },
      },
      emailDispatch: {
        async findUnique(args: { where: { id: string } }) {
          return box.state.dispatches.find((dispatch) => dispatch.id === args.where.id) ?? null;
        },
        async findFirst(args: { where: { orderId: string } }) {
          return box.state.dispatches.find((dispatch) => dispatch.orderId === args.where.orderId) ?? null;
        },
        async create(args: { data: Omit<DispatchRow, "id" | "providerMessageId" | "failureReason" | "deliveryStatus" | "sentAt"> & Record<string, unknown> }) {
          const row: DispatchRow = {
            id: nextId("mail"),
            orderId: args.data.orderId,
            status: args.data.status,
            recipient: args.data.recipient,
            subject: args.data.subject,
            body: args.data.body,
            senderId: args.data.senderId,
            codeCount: args.data.codeCount,
            providerMessageId: null,
            failureReason: null,
            deliveryStatus: null,
            sentAt: null,
          };
          box.state.dispatches.push(row);
          return row;
        },
        async update(args: { where: { id: string }; data: Partial<DispatchRow> }) {
          const row = box.state.dispatches.find((dispatch) => dispatch.id === args.where.id);
          if (!row) throw new Error("missing dispatch");
          Object.assign(row, args.data);
          return row;
        },
        async updateMany(args: { where: { id: string; status?: string }; data: Partial<DispatchRow> }) {
          const rows = box.state.dispatches.filter(
            (dispatch) =>
              dispatch.id === args.where.id &&
              (args.where.status == null || dispatch.status === args.where.status),
          );
          for (const row of rows) Object.assign(row, args.data);
          return { count: rows.length };
        },
      },
      systemSetting: {
        async findUnique() {
          return null;
        },
      },
      auditLog: {
        async create(args: { data: Omit<AuditRow, "id" | "createdAt"> }) {
          if (box.failAudit) throw new Error("audit failed");
          const row: AuditRow = {
            id: nextId("aud"),
            createdAt: new Date(),
            entityType: args.data.entityType,
            entityId: args.data.entityId,
            orderId: args.data.orderId,
            action: args.data.action,
            actorId: args.data.actorId,
            detail: args.data.detail,
          };
          box.state.audits.push(row);
          return row;
        },
      },
    };
  }

  const prisma = {
    ...models(),
    async $transaction(run: (tx: ReturnType<typeof models> & {
      $executeRaw: (strings: TemplateStringsArray) => Promise<number>;
      $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Array<{ id: string }>>;
    }) => Promise<unknown>) {
      let release: () => void = () => undefined;
      let snapshot: MemoryState | null = null;
      box.depth += 1;
      const tx = {
        ...models(),
        async $executeRaw(strings: TemplateStringsArray) {
          const sql = Array.from(strings).join(" ");
          box.sql.push(sql);
          if (!sql.includes("lock_timeout")) throw new Error("missing lock_timeout");
          return 0;
        },
        async $queryRaw(strings: TemplateStringsArray, ...values: unknown[]) {
          const sql = Array.from(strings).join(" ");
          box.sql.push(sql);
          if (!sql.includes("FOR UPDATE") || !sql.includes('"Order"')) {
            throw new Error("missing order row lock");
          }
          release = await acquire(String(values[0]));
          snapshot = structuredClone(box.state);
          const order = box.state.orders.find((row) => row.id === values[0]);
          return order ? [{ id: order.id }] : [];
        },
      };
      try {
        return await run(tx);
      } catch (error) {
        if (snapshot) box.state = snapshot;
        throw error;
      } finally {
        box.depth -= 1;
        release();
      }
    },
  };

  return { box, prisma, tails };
});

vi.mock("@/lib/prisma", () => ({ prisma: memory.prisma }));
vi.mock("@/lib/services/notification-service", () => ({
  notifyAdministrator: async () => undefined,
}));

import { OrderLockError, withOrderWriteLock } from "@/lib/services/order-write-lock";
import { recordDecision } from "@/lib/services/approval-service";
import { prepareDelivery } from "@/lib/services/delivery-service";
import { recoverInFlightDispatch, sendEmail } from "@/lib/services/email-service";

function emptyState(): MemoryState {
  return { orders: [], approvals: [], payments: [], deliveries: [], dispatches: [], audits: [] };
}

function approvalOrder(): OrderRow {
  return {
    id: "ord-1",
    status: "AWAITING_ADMIN_APPROVAL",
    reference: "NAX-1",
    approvals: [],
    customer: { name: "Customer", email: "customer@example.com" },
    items: [{ name: "Plan" }],
    codes: [],
    purchase: null,
    storefrontItems: [],
    inspections: [],
  };
}

function readyOrder(): OrderRow {
  return {
    id: "ord-1",
    status: "DELIVERY_AUTHORIZED",
    reference: "NAX-1",
    approvals: [
      { stage: "payment_approval", status: "approved", actorId: "human-1" },
      { stage: "delivery_authorization", status: "approved", actorId: "human-1" },
    ],
    customer: { name: "Customer", email: "customer@example.com" },
    items: [{ name: "Plan" }],
    codes: [{ code: "CODE-1", status: "retrieved" }],
    purchase: { status: "executed" },
    storefrontItems: [],
    inspections: [{ status: "passed" }],
  };
}

describe("PostgreSQL order row lock", () => {
  beforeEach(() => {
    memory.box.state = emptyState();
    memory.box.failAudit = false;
    memory.box.depth = 0;
    memory.box.sql = [];
    memory.box.sequence = 0;
    memory.box.onOrderRead = null;
    memory.tails.clear();
  });

  it("locks the order row before the callback and stops when the row is missing", async () => {
    memory.box.state.orders.push(approvalOrder());
    let ran = false;
    await withOrderWriteLock("ord-1", async () => {
      ran = true;
      return "done";
    });
    expect(ran).toBe(true);
    expect(memory.box.sql.some((sql) => sql.includes("lock_timeout"))).toBe(true);
    expect(memory.box.sql.some((sql) => sql.includes("FOR UPDATE") && sql.includes('"Order"'))).toBe(true);

    ran = false;
    await expect(
      withOrderWriteLock("missing", async () => {
        ran = true;
      }),
    ).rejects.toBeInstanceOf(OrderLockError);
    expect(ran).toBe(false);
  });

  it("lets different orders proceed together and serialises the same order", async () => {
    memory.box.state.orders.push({ ...approvalOrder(), id: "ord-a" }, { ...approvalOrder(), id: "ord-b" });
    let current = 0;
    let max = 0;
    const hold = (orderId: string) =>
      withOrderWriteLock(orderId, async () => {
        current += 1;
        max = Math.max(max, current);
        await new Promise((resolve) => setTimeout(resolve, 20));
        current -= 1;
      });

    await Promise.all([hold("ord-a"), hold("ord-b"), hold("ord-a")]);
    expect(max).toBe(2);
  });

  it("allows one payment approval and rolls the duplicate back", async () => {
    memory.box.state.orders.push(approvalOrder());
    memory.box.state.payments.push({
      id: "pay-1",
      orderId: "ord-1",
      status: "AWAITING_ADMIN_APPROVAL",
      amount: "100.00",
      currency: "SAR",
      createdAt: new Date(),
    });
    const input = {
      orderId: "ord-1",
      stage: "payment_approval" as const,
      decision: "approve" as const,
      actorId: "human-1",
      actorRole: "administrator",
      reason: "The bank row matches the order.",
    };

    const results = await Promise.allSettled([recordDecision(input), recordDecision(input)]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(memory.box.state.approvals.filter((row) => row.status === "approved")).toHaveLength(1);
    expect(memory.box.state.orders[0]?.status).toBe("PAYMENT_APPROVED");
    expect(memory.box.state.payments[0]?.status).toBe("ADMIN_APPROVED");
  });

  it("rolls back the approval when the audit write fails", async () => {
    memory.box.state.orders.push(approvalOrder());
    memory.box.state.payments.push({
      id: "pay-1",
      orderId: "ord-1",
      status: "AWAITING_ADMIN_APPROVAL",
      amount: "100.00",
      currency: "SAR",
      createdAt: new Date(),
    });
    memory.box.failAudit = true;
    await expect(
      recordDecision({
        orderId: "ord-1",
        stage: "payment_approval",
        decision: "approve",
        actorId: "human-1",
        actorRole: "administrator",
        reason: "The bank row matches the order.",
      }),
    ).rejects.toThrow(/audit failed/);
    expect(memory.box.state.approvals).toHaveLength(0);
    expect(memory.box.state.orders[0]?.status).toBe("AWAITING_ADMIN_APPROVAL");
    expect(memory.box.state.payments[0]?.status).toBe("AWAITING_ADMIN_APPROVAL");
  });

  it("refuses an AI approval before taking the lock", async () => {
    memory.box.state.orders.push(approvalOrder());
    await expect(
      recordDecision({
        orderId: "ord-1",
        stage: "payment_approval",
        decision: "approve",
        actorId: "human-1",
        actorRole: "agent",
        reason: "The bank row matches the order.",
      }),
    ).rejects.toThrow(/AI employee/);
    expect(memory.box.sql).toHaveLength(0);
    expect(memory.box.state.approvals).toHaveLength(0);
  });

  it("refuses a missing order", async () => {
    await expect(
      recordDecision({
        orderId: "missing",
        stage: "payment_approval",
        decision: "reject",
        actorId: "human-1",
        actorRole: "administrator",
        reason: "The order is not on file.",
      }),
    ).rejects.toThrow(/does not exist/);
  });

  it("prepares one delivery and keeps the duplicate out", async () => {
    memory.box.state.orders.push(readyOrder());
    const results = await Promise.allSettled([
      prepareDelivery({ orderId: "ord-1", actorId: "human-1" }),
      prepareDelivery({ orderId: "ord-1", actorId: "human-1" }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(memory.box.state.deliveries).toHaveLength(1);
    expect(memory.box.state.dispatches).toHaveLength(1);
    expect(memory.box.state.orders[0]?.status).toBe("DELIVERY_IN_PROGRESS");
  });

  it("rolls the prepared delivery back when queueing fails", async () => {
    memory.box.state.orders.push(readyOrder());
    await expect(
      prepareDelivery({ orderId: "ord-1", actorId: "human-1", simulateQueueFailure: true }),
    ).rejects.toThrow(/could not be queued/);
    expect(memory.box.state.deliveries).toHaveLength(0);
    expect(memory.box.state.dispatches).toHaveLength(0);
    expect(memory.box.state.orders[0]?.status).toBe("DELIVERY_AUTHORIZED");
    expect(memory.box.state.audits.some((audit) => audit.action === "delivery.prepare_failed")).toBe(true);
  });

  it("does not call the email provider while the order lock is held", async () => {
    memory.box.state.orders.push(readyOrder());
    memory.box.state.dispatches.push({
      id: "mail-1",
      orderId: "ord-1",
      status: "queued",
      recipient: "customer@example.com",
      subject: "Your code",
      body: "hidden",
      senderId: "human-1",
      codeCount: 1,
      providerMessageId: null,
      failureReason: null,
      deliveryStatus: null,
      sentAt: null,
    });
    let depthDuringSend = -1;
    let sends = 0;
    const provider = {
      send: async () => {
        depthDuringSend = memory.box.depth;
        sends += 1;
        return { messageId: "provider-1" };
      },
    };

    const results = await Promise.allSettled([
      sendEmail("mail-1", provider),
      sendEmail("mail-1", provider),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(sends).toBe(1);
    expect(depthDuringSend).toBe(0);
    expect(memory.box.state.dispatches[0]?.status).toBe("sent");
    expect(memory.box.state.audits.some((audit) => audit.detail.includes("hidden"))).toBe(false);
  });

  it("does not call the provider when delivery is not authorised", async () => {
    const order = readyOrder();
    order.approvals = order.approvals.filter((approval) => approval.stage !== "delivery_authorization");
    memory.box.state.orders.push(order);
    memory.box.state.dispatches.push({
      id: "mail-1",
      orderId: "ord-1",
      status: "queued",
      recipient: "customer@example.com",
      subject: "Your code",
      body: "hidden",
      senderId: null,
      codeCount: 1,
      providerMessageId: null,
      failureReason: null,
      deliveryStatus: null,
      sentAt: null,
    });
    let sends = 0;
    await expect(
      sendEmail("mail-1", {
        send: async () => {
          sends += 1;
          return { messageId: "provider-1" };
        },
      }),
    ).rejects.toThrow(/not sent/);
    expect(sends).toBe(0);
    expect(memory.box.state.dispatches[0]?.status).toBe("queued");
  });

  it("records a provider rejection as failed and does not keep the lock during the call", async () => {
    memory.box.state.orders.push(readyOrder());
    memory.box.state.dispatches.push({
      id: "mail-1",
      orderId: "ord-1",
      status: "queued",
      recipient: "customer@example.com",
      subject: "Your code",
      body: "hidden",
      senderId: "human-1",
      codeCount: 1,
      providerMessageId: null,
      failureReason: null,
      deliveryStatus: null,
      sentAt: null,
    });
    let depthDuringSend = -1;
    const result = await sendEmail("mail-1", {
      send: async () => {
        depthDuringSend = memory.box.depth;
        throw new Error("provider rejected");
      },
    });
    expect(result.sent).toBe(false);
    expect(depthDuringSend).toBe(0);
    expect(memory.box.state.dispatches[0]?.status).toBe("failed");
    expect(memory.box.state.audits.some((audit) => audit.detail.includes("hidden"))).toBe(false);
  });

  it("marks an empty provider response unknown and does not send again", async () => {
    memory.box.state.orders.push(readyOrder());
    memory.box.state.dispatches.push({
      id: "mail-1",
      orderId: "ord-1",
      status: "queued",
      recipient: "customer@example.com",
      subject: "Your code",
      body: "hidden",
      senderId: "human-1",
      codeCount: 1,
      providerMessageId: null,
      failureReason: null,
      deliveryStatus: null,
      sentAt: null,
    });
    let sends = 0;
    const provider = {
      send: async () => {
        sends += 1;
        return { messageId: "  " };
      },
    };
    const result = await sendEmail("mail-1", provider);
    expect(result.sent).toBe(false);
    expect(memory.box.state.dispatches[0]?.status).toBe("unknown");
    await expect(sendEmail("mail-1", provider)).rejects.toThrow(/unknown outcome/);
    expect(sends).toBe(1);
  });

  it("turns a stale sending dispatch into unknown without calling a provider", async () => {
    memory.box.state.orders.push(readyOrder());
    memory.box.state.dispatches.push({
      id: "mail-1",
      orderId: "ord-1",
      status: "sending",
      recipient: "customer@example.com",
      subject: "Your code",
      body: "hidden",
      senderId: "human-1",
      codeCount: 1,
      providerMessageId: null,
      failureReason: null,
      deliveryStatus: null,
      sentAt: null,
    });
    const results = await Promise.all([
      recoverInFlightDispatch("mail-1"),
      recoverInFlightDispatch("mail-1"),
    ]);
    expect(results.filter((result) => result.changed)).toHaveLength(1);
    expect(memory.box.state.dispatches[0]?.status).toBe("unknown");
    expect(memory.box.state.audits.some((audit) => audit.detail.includes("hidden"))).toBe(false);
    expect(memory.box.state.audits.some((audit) => audit.action === "email.outcome_unknown")).toBe(true);
  });

  it("fails a claimed dispatch when authorisation is revoked before the provider call", async () => {
    memory.box.state.orders.push(readyOrder());
    memory.box.state.dispatches.push({
      id: "mail-1",
      orderId: "ord-1",
      status: "queued",
      recipient: "customer@example.com",
      subject: "Your code",
      body: "hidden",
      senderId: "human-1",
      codeCount: 1,
      providerMessageId: null,
      failureReason: null,
      deliveryStatus: null,
      sentAt: null,
    });
    let reads = 0;
    memory.box.onOrderRead = () => {
      reads += 1;
      if (reads === 2) {
        const order = memory.box.state.orders[0];
        if (order) order.approvals = [];
      }
    };
    let sends = 0;
    const result = await sendEmail("mail-1", {
      send: async () => {
        sends += 1;
        return { messageId: "provider-1" };
      },
    });
    expect(sends).toBe(0);
    expect(result.sent).toBe(false);
    expect(memory.box.state.dispatches[0]?.status).toBe("failed");
  });

  it("records unknown when delivery authorisation is no longer valid and does not send", async () => {
    const order = readyOrder();
    order.approvals = order.approvals.filter((approval) => approval.stage !== "delivery_authorization");
    memory.box.state.orders.push(order);
    memory.box.state.dispatches.push({
      id: "mail-1",
      orderId: "ord-1",
      status: "sending",
      recipient: "customer@example.com",
      subject: "Your code",
      body: "hidden",
      senderId: "human-1",
      codeCount: 1,
      providerMessageId: null,
      failureReason: null,
      deliveryStatus: null,
      sentAt: null,
    });
    const result = await recoverInFlightDispatch("mail-1");
    expect(result).toEqual({ status: "unknown", changed: true });
    const audit = memory.box.state.audits.find((row) => row.action === "email.outcome_unknown");
    expect(audit?.detail).toContain('"authorized":false');
    expect(audit?.detail).not.toContain("hidden");
    await expect(sendEmail("mail-1", { send: async () => ({ messageId: "again" }) })).rejects.toThrow(
      /unknown outcome/,
    );
  });

  it("rolls a recovery back to sending when the audit write fails", async () => {
    memory.box.state.orders.push(readyOrder());
    memory.box.state.dispatches.push({
      id: "mail-1",
      orderId: "ord-1",
      status: "sending",
      recipient: "customer@example.com",
      subject: "Your code",
      body: "hidden",
      senderId: "human-1",
      codeCount: 1,
      providerMessageId: null,
      failureReason: null,
      deliveryStatus: null,
      sentAt: null,
    });
    memory.box.failAudit = true;
    await expect(recoverInFlightDispatch("mail-1")).rejects.toThrow(/audit failed/);
    expect(memory.box.state.dispatches[0]?.status).toBe("sending");
    expect(memory.box.state.audits).toHaveLength(0);
  });
});
