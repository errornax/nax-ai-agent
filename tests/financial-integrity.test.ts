import { beforeEach, describe, expect, it, vi } from "vitest";

interface OrderRow {
  id: string;
  status: string;
  reference: string;
  totalAmount: string;
  expectedAmount: string | null;
  currency: string;
  approvals: Array<{ stage: string; status: string; actorId: string | null }>;
}

interface PaymentRow {
  id: string;
  orderId: string;
  status: string;
  amount: string;
  currency: string;
  provider: string;
  gatewayReference: string | null;
  verificationMethod: string | null;
  verifiedAt: Date | null;
}

interface PurchaseRow {
  id: string;
  orderId: string;
  status: string;
  externalReference: string | null;
  evidence: string;
}

interface RequestRow {
  id: string;
  orderId: string;
  purchaseId: string;
  status: string;
}

interface BankRow {
  id: string;
  status: string;
  matchedPaymentId: string | null;
  matchedOrderId: string | null;
}

interface LedgerRow {
  id: string;
  orderId: string;
  account: string;
  direction: string;
  amount: string;
  currency: string;
  memo: string | null;
}

interface AuditRow {
  id: string;
  action: string;
  orderId: string | null;
  detail: string;
}

interface MemoryState {
  orders: OrderRow[];
  payments: PaymentRow[];
  purchases: PurchaseRow[];
  requests: RequestRow[];
  banks: BankRow[];
  ledger: LedgerRow[];
  audits: AuditRow[];
}

const memory = vi.hoisted(() => {
  const box: {
    state: MemoryState;
    failAuditAction: string | null;
    failPaymentUpdate: boolean;
    sequence: number;
  } = {
    state: { orders: [], payments: [], purchases: [], requests: [], banks: [], ledger: [], audits: [] },
    failAuditAction: null,
    failPaymentUpdate: false,
    sequence: 0,
  };
  const tails = new Map<string, Promise<void>>();

  function acquire(key: string): Promise<() => void> {
    const previous = tails.get(key) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    tails.set(key, previous.then(() => gate));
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
          return box.state.orders.find((order) => order.id === args.where.id) ?? null;
        },
        async update(args: { where: { id: string }; data: Partial<OrderRow> }) {
          const order = box.state.orders.find((row) => row.id === args.where.id);
          if (!order) throw new Error("missing order");
          Object.assign(order, args.data);
          return order;
        },
      },
      payment: {
        async findUnique(args: { where: { id: string } }) {
          const payment = box.state.payments.find((row) => row.id === args.where.id) ?? null;
          if (!payment) return null;
          const order = box.state.orders.find((row) => row.id === payment.orderId) ?? null;
          return { ...payment, order };
        },
        async update(args: { where: { id: string }; data: Partial<PaymentRow> }) {
          if (box.failPaymentUpdate) throw new Error("payment update failed");
          const payment = box.state.payments.find((row) => row.id === args.where.id);
          if (!payment) throw new Error("missing payment");
          Object.assign(payment, args.data);
          return payment;
        },
      },
      purchase: {
        async update(args: { where: { id: string }; data: Partial<PurchaseRow> }) {
          const purchase = box.state.purchases.find((row) => row.id === args.where.id);
          if (!purchase) throw new Error("missing purchase");
          Object.assign(purchase, args.data);
          return purchase;
        },
      },
      purchaseRequest: {
        async findUnique(args: { where: { id: string } }) {
          const request = box.state.requests.find((row) => row.id === args.where.id) ?? null;
          if (!request) return null;
          const purchase = box.state.purchases.find((row) => row.id === request.purchaseId) ?? null;
          const order = box.state.orders.find((row) => row.id === request.orderId) ?? null;
          return { ...request, purchase, order };
        },
        async update(args: { where: { id: string }; data: Partial<RequestRow> }) {
          const request = box.state.requests.find((row) => row.id === args.where.id);
          if (!request) throw new Error("missing request");
          Object.assign(request, args.data);
          return request;
        },
      },
      bankTransaction: {
        async findUnique(args: { where: { id: string } }) {
          return box.state.banks.find((row) => row.id === args.where.id) ?? null;
        },
        async update(args: { where: { id: string }; data: Partial<BankRow> }) {
          const bank = box.state.banks.find((row) => row.id === args.where.id);
          if (!bank) throw new Error("missing bank transaction");
          Object.assign(bank, args.data);
          return bank;
        },
      },
      ledgerEntry: {
        async findFirst(args: { where: Partial<LedgerRow> }) {
          return (
            box.state.ledger.find((row) =>
              Object.entries(args.where).every(([key, value]) => row[key as keyof LedgerRow] === value),
            ) ?? null
          );
        },
        async create(args: { data: Omit<LedgerRow, "id"> }) {
          const row: LedgerRow = { id: nextId("led"), ...args.data };
          box.state.ledger.push(row);
          return row;
        },
      },
      auditLog: {
        async create(args: { data: { action: string; orderId?: string | null; detail: string } }) {
          if (box.failAuditAction && args.data.action === box.failAuditAction) {
            throw new Error("audit failed");
          }
          const row: AuditRow = {
            id: nextId("aud"),
            action: args.data.action,
            orderId: args.data.orderId ?? null,
            detail: args.data.detail,
          };
          box.state.audits.push(row);
          return { ...row, createdAt: new Date(), entityType: "Test", entityId: row.id, actorId: null };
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
      const tx = {
        ...models(),
        async $executeRaw(strings: TemplateStringsArray) {
          const sql = Array.from(strings).join(" ");
          if (!sql.includes("lock_timeout")) throw new Error("missing lock_timeout");
          return 0;
        },
        async $queryRaw(strings: TemplateStringsArray, ...values: unknown[]) {
          const sql = Array.from(strings).join(" ");
          const id = String(values[0]);
          if (sql.includes('"Order"') && sql.includes("FOR UPDATE")) {
            release = await acquire(`order:${id}`);
            snapshot ??= structuredClone(box.state);
            return box.state.orders.some((order) => order.id === id) ? [{ id }] : [];
          }
          if (sql.includes('"BankTransaction"') && sql.includes("FOR UPDATE")) {
            if (snapshot == null) {
              release = await acquire(`bank:${id}`);
              snapshot = structuredClone(box.state);
            }
            return box.state.banks.some((bank) => bank.id === id) ? [{ id }] : [];
          }
          throw new Error(`unexpected sql ${sql}`);
        },
      };
      try {
        return await run(tx);
      } catch (error) {
        if (snapshot) box.state = snapshot;
        throw error;
      } finally {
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

import { verifyPayment, setPaymentStatus } from "@/lib/services/payment-service";
import { recordPurchaseExecution } from "@/lib/services/procurement-service";
import { applyMatchProposals } from "@/lib/services/statement-service";
import { postLedgerEntry } from "@/lib/services/reporting-service";
import { transitionOrder } from "@/lib/services/order-service";

function reset(): void {
  memory.box.state = { orders: [], payments: [], purchases: [], requests: [], banks: [], ledger: [], audits: [] };
  memory.box.failAuditAction = null;
  memory.box.failPaymentUpdate = false;
  memory.box.sequence = 0;
  memory.tails.clear();
}

describe("financial transaction integrity", () => {
  beforeEach(reset);

  it("verifies a payment once and rolls back when the audit write fails", async () => {
    memory.box.state.orders.push({
      id: "ord-1",
      status: "TRANSFER_REPORTED",
      reference: "NAX-1",
      totalAmount: "100.00",
      expectedAmount: "100.00",
      currency: "SAR",
      approvals: [],
    });
    memory.box.state.payments.push({
      id: "pay-1",
      orderId: "ord-1",
      status: "UNDER_VERIFICATION",
      amount: "100.00",
      currency: "SAR",
      provider: "urpay",
      gatewayReference: null,
      verificationMethod: null,
      verifiedAt: null,
    });
    const input = {
      gatewayReference: "GW-1",
      verificationMethod: "gateway_api_callback",
      actorId: "human-1",
    };
    const results = await Promise.allSettled([
      verifyPayment("pay-1", input),
      verifyPayment("pay-1", input),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(2);
    expect(memory.box.state.payments[0]?.status).toBe("PAYMENT_VERIFIED");
    expect(memory.box.state.orders[0]?.status).toBe("AWAITING_ADMIN_APPROVAL");
    expect(memory.box.state.audits.filter((audit) => audit.action === "payment.verified")).toHaveLength(1);

    reset();
    memory.box.state.orders.push({
      id: "ord-1",
      status: "TRANSFER_REPORTED",
      reference: "NAX-1",
      totalAmount: "100.00",
      expectedAmount: "100.00",
      currency: "SAR",
      approvals: [],
    });
    memory.box.state.payments.push({
      id: "pay-1",
      orderId: "ord-1",
      status: "UNDER_VERIFICATION",
      amount: "100.00",
      currency: "SAR",
      provider: "urpay",
      gatewayReference: null,
      verificationMethod: null,
      verifiedAt: null,
    });
    memory.box.failAuditAction = "payment.verified";
    await expect(verifyPayment("pay-1", input)).rejects.toThrow(/audit failed/);
    expect(memory.box.state.payments[0]?.status).toBe("UNDER_VERIFICATION");
    expect(memory.box.state.orders[0]?.status).toBe("TRANSFER_REPORTED");
    expect(memory.box.state.audits).toHaveLength(0);
  });

  it("refunds a payment once and keeps the audit with the status change", async () => {
    memory.box.state.orders.push({
      id: "ord-1",
      status: "COMPLETED",
      reference: "NAX-1",
      totalAmount: "100.00",
      expectedAmount: "100.00",
      currency: "SAR",
      approvals: [],
    });
    memory.box.state.payments.push({
      id: "pay-1",
      orderId: "ord-1",
      status: "ADMIN_APPROVED",
      amount: "100.00",
      currency: "SAR",
      provider: "urpay",
      gatewayReference: "GW-1",
      verificationMethod: "gateway_api_callback",
      verifiedAt: new Date(),
    });
    await Promise.all([
      setPaymentStatus("pay-1", "REFUNDED", "human-1"),
      setPaymentStatus("pay-1", "REFUNDED", "human-1"),
    ]);
    expect(memory.box.state.payments[0]?.status).toBe("REFUNDED");
    expect(memory.box.state.audits.filter((audit) => audit.action === "payment.refunded")).toHaveLength(1);
  });

  it("records one purchase execution and refuses a revoked approval", async () => {
    const order: OrderRow = {
      id: "ord-1",
      status: "PURCHASE_APPROVED",
      reference: "NAX-1",
      totalAmount: "100.00",
      expectedAmount: "100.00",
      currency: "SAR",
      approvals: [
        { stage: "payment_approval", status: "approved", actorId: "human-1" },
        { stage: "purchase_approval", status: "approved", actorId: "human-1" },
      ],
    };
    memory.box.state.orders.push(order);
    memory.box.state.purchases.push({
      id: "pur-1",
      orderId: "ord-1",
      status: "prepared",
      externalReference: null,
      evidence: "{}",
    });
    memory.box.state.requests.push({
      id: "req-1",
      orderId: "ord-1",
      purchaseId: "pur-1",
      status: "approved",
    });
    const input = { purchaseRequestId: "req-1", externalReference: "SUP-1", actorId: "human-1" };
    await Promise.all([recordPurchaseExecution(input), recordPurchaseExecution(input)]);
    expect(memory.box.state.purchases[0]?.status).toBe("executed");
    expect(memory.box.state.requests[0]?.status).toBe("executed");
    expect(memory.box.state.orders[0]?.status).toBe("PURCHASE_COMPLETED");
    expect(memory.box.state.audits.filter((audit) => audit.action === "purchase.executed")).toHaveLength(1);

    reset();
    memory.box.state.orders.push({ ...order, approvals: [] });
    memory.box.state.purchases.push({
      id: "pur-1",
      orderId: "ord-1",
      status: "prepared",
      externalReference: null,
      evidence: "{}",
    });
    memory.box.state.requests.push({
      id: "req-1",
      orderId: "ord-1",
      purchaseId: "pur-1",
      status: "approved",
    });
    await expect(recordPurchaseExecution(input)).rejects.toThrow(/not been approved/);
    expect(memory.box.state.purchases[0]?.status).toBe("prepared");
    expect(memory.box.state.audits).toHaveLength(0);
  });

  it("matches a bank transaction once and rolls back a failed payment update", async () => {
    memory.box.state.orders.push({
      id: "ord-1",
      status: "TRANSFER_REPORTED",
      reference: "NAX-1",
      totalAmount: "100.00",
      expectedAmount: "100.00",
      currency: "SAR",
      approvals: [],
    });
    memory.box.state.payments.push({
      id: "pay-1",
      orderId: "ord-1",
      status: "AWAITING_TRANSFER",
      amount: "100.00",
      currency: "SAR",
      provider: "urpay",
      gatewayReference: null,
      verificationMethod: null,
      verifiedAt: null,
    });
    memory.box.state.banks.push({
      id: "bank-1",
      status: "UNMATCHED",
      matchedPaymentId: null,
      matchedOrderId: null,
    });
    const proposal = {
      transactionId: "bank-1",
      status: "MATCHED",
      matchedPaymentId: "pay-1",
      matchedOrderId: "ord-1",
      reason: "reference and amount agree",
    };
    const results = await Promise.all([
      applyMatchProposals([proposal], "human-1"),
      applyMatchProposals([proposal], "human-1"),
    ]);
    expect(results.reduce((sum, result) => sum + result.matched, 0)).toBe(1);
    expect(memory.box.state.banks[0]?.status).toBe("MATCHED");
    expect(memory.box.state.payments[0]?.status).toBe("UNDER_VERIFICATION");
    expect(memory.box.state.audits.filter((audit) => audit.action === "transaction.matched")).toHaveLength(1);

    reset();
    memory.box.state.orders.push({
      id: "ord-1",
      status: "TRANSFER_REPORTED",
      reference: "NAX-1",
      totalAmount: "100.00",
      expectedAmount: null,
      currency: "SAR",
      approvals: [],
    });
    memory.box.state.payments.push({
      id: "pay-1",
      orderId: "ord-1",
      status: "AWAITING_TRANSFER",
      amount: "100.00",
      currency: "SAR",
      provider: "urpay",
      gatewayReference: null,
      verificationMethod: null,
      verifiedAt: null,
    });
    memory.box.state.banks.push({
      id: "bank-1",
      status: "UNMATCHED",
      matchedPaymentId: null,
      matchedOrderId: null,
    });
    memory.box.failPaymentUpdate = true;
    await expect(applyMatchProposals([proposal], "human-1")).rejects.toThrow(/payment update failed/);
    expect(memory.box.state.banks[0]?.status).toBe("UNMATCHED");
    expect(memory.box.state.payments[0]?.status).toBe("AWAITING_TRANSFER");
    expect(memory.box.state.audits).toHaveLength(0);
  });

  it("posts one ledger entry for the same business event", async () => {
    memory.box.state.orders.push({
      id: "ord-1",
      status: "PAYMENT_APPROVED",
      reference: "NAX-1",
      totalAmount: "100.00",
      expectedAmount: "100.00",
      currency: "SAR",
      approvals: [],
    });
    const input = {
      orderId: "ord-1",
      account: "4000",
      direction: "credit" as const,
      amount: "100.00",
      memo: "payment-verified:pay-1",
    };
    await Promise.all([postLedgerEntry(input), postLedgerEntry(input)]);
    expect(memory.box.state.ledger).toHaveLength(1);
    expect(memory.box.state.audits.filter((audit) => audit.action === "ledger.posted")).toHaveLength(1);
    await expect(postLedgerEntry({ ...input, orderId: null })).rejects.toThrow(/must name an order/);
  });

  it("keeps distinct ledger amounts and memos as separate events", async () => {
    memory.box.state.orders.push({
      id: "ord-1",
      status: "PAYMENT_APPROVED",
      reference: "NAX-1",
      totalAmount: "100.00",
      expectedAmount: "100.00",
      currency: "SAR",
      approvals: [],
    });
    await postLedgerEntry({
      orderId: "ord-1",
      account: "4000",
      direction: "credit",
      amount: "100.00",
      memo: "payment-verified:pay-1",
    });
    await postLedgerEntry({
      orderId: "ord-1",
      account: "4000",
      direction: "credit",
      amount: "40.00",
      memo: "supplier-cost:req-1",
    });
    await postLedgerEntry({
      orderId: "ord-1",
      account: "5000",
      direction: "debit",
      amount: "100.00",
      memo: "payment-verified:pay-1",
    });
    expect(memory.box.state.ledger).toHaveLength(3);
    expect(memory.box.state.audits.filter((audit) => audit.action === "ledger.posted")).toHaveLength(3);
  });

  it("rolls a ledger entry back when its audit write fails", async () => {
    memory.box.state.orders.push({
      id: "ord-1",
      status: "PAYMENT_APPROVED",
      reference: "NAX-1",
      totalAmount: "100.00",
      expectedAmount: "100.00",
      currency: "SAR",
      approvals: [],
    });
    memory.box.failAuditAction = "ledger.posted";
    await expect(
      postLedgerEntry({
        orderId: "ord-1",
        account: "4000",
        direction: "credit",
        amount: "100.00",
        memo: "payment-verified:pay-1",
      }),
    ).rejects.toThrow(/audit failed/);
    expect(memory.box.state.ledger).toHaveLength(0);
    expect(memory.box.state.audits).toHaveLength(0);
  });

  it("keeps one of two conflicting order transitions and its audit", async () => {
    memory.box.state.orders.push({
      id: "ord-1",
      status: "PAYMENT_UNDER_VERIFICATION",
      reference: "NAX-1",
      totalAmount: "100.00",
      expectedAmount: "100.00",
      currency: "SAR",
      approvals: [],
    });
    const results = await Promise.allSettled([
      transitionOrder("ord-1", "PAYMENT_VERIFIED", { actorId: "human-1" }),
      transitionOrder("ord-1", "PAYMENT_MISMATCH", { actorId: "human-1" }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(["PAYMENT_VERIFIED", "PAYMENT_MISMATCH"]).toContain(memory.box.state.orders[0]?.status);
    expect(memory.box.state.audits.filter((audit) => audit.action === "order.status_changed")).toHaveLength(1);
  });
});
