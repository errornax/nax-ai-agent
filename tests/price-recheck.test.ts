import { beforeEach, describe, expect, it, vi } from "vitest";

interface OrderRow {
  id: string;
  status: string;
  approvals: Array<{ stage: string; status: string; actorId: string | null }>;
}

interface PurchaseRow {
  id: string;
  orderId: string;
  status: string;
  unitCost: string;
  unitPrice: string;
  amount: string;
  expectedProfit: string;
  evidence: string;
  externalReference: string | null;
}

interface RequestRow {
  id: string;
  orderId: string;
  purchaseId: string;
  status: string;
  unitCost: string;
  totalCost: string;
  expectedProfit: string;
  revenueAmount: string;
  quantity: number;
  currency: string;
  supplierId: string;
  productId: string | null;
  evidence: string;
}

interface PriceChangeRow {
  id: string;
  orderId: string | null;
  action: string;
  previousPrice: string;
  newPrice: string;
}

interface AuditRow {
  action: string;
  detail: string;
}

interface MemoryState {
  orders: OrderRow[];
  purchases: PurchaseRow[];
  requests: RequestRow[];
  priceChanges: PriceChangeRow[];
  audits: AuditRow[];
}

const memory = vi.hoisted(() => {
  const box: { state: MemoryState; failAuditAction: string | null; sequence: number } = {
    state: { orders: [], purchases: [], requests: [], priceChanges: [], audits: [] },
    failAuditAction: null,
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
          const request = box.state.requests.find((row) => row.id === args.where.id);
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
      priceChange: {
        async create(args: { data: Omit<PriceChangeRow, "id"> }) {
          const row: PriceChangeRow = { id: nextId("price"), ...args.data };
          box.state.priceChanges.push(row);
          return row;
        },
      },
      auditLog: {
        async create(args: { data: { action: string; detail: string } }) {
          if (box.failAuditAction && args.data.action === box.failAuditAction) {
            throw new Error("audit failed");
          }
          const row: AuditRow = { action: args.data.action, detail: args.data.detail };
          box.state.audits.push(row);
          return {
            id: nextId("aud"),
            ...row,
            createdAt: new Date(),
            entityType: "Test",
            entityId: "aud",
            actorId: null,
            orderId: null,
          };
        },
      },
    };
  }

  const prisma = {
    ...models(),
    async $transaction(
      run: (tx: ReturnType<typeof models> & {
        $executeRaw: (strings: TemplateStringsArray) => Promise<number>;
        $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Array<{ id: string }>>;
      }) => Promise<unknown>,
    ) {
      let release: () => void = () => undefined;
      let snapshot: MemoryState | null = null;
      const started = structuredClone(box.state);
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
          throw new Error(`unexpected sql ${sql}`);
        },
      };
      try {
        return await run(tx);
      } catch (error) {
        box.state = snapshot ?? started;
        throw error;
      } finally {
        release();
      }
    },
  };

  return { box, prisma, tails };
});

vi.mock("@/lib/prisma", () => ({ prisma: memory.prisma }));

import { recordPurchaseExecution, recheckPriceBeforeExecution } from "@/lib/services/procurement-service";

function seed(status = "approved"): void {
  memory.box.state.orders.push({
    id: "ord-1",
    status: "PURCHASE_APPROVED",
    approvals: [
      { stage: "payment_approval", status: "approved", actorId: "human-1" },
      { stage: "purchase_approval", status: "approved", actorId: "human-1" },
    ],
  });
  memory.box.state.purchases.push({
    id: "pur-1",
    orderId: "ord-1",
    status: "prepared",
    unitCost: "100.00",
    unitPrice: "100.00",
    amount: "100.00",
    expectedProfit: "100.00",
    evidence: "{}",
    externalReference: null,
  });
  memory.box.state.requests.push({
    id: "req-1",
    orderId: "ord-1",
    purchaseId: "pur-1",
    status,
    unitCost: "100.00",
    totalCost: "100.00",
    expectedProfit: "100.00",
    revenueAmount: "200.00",
    quantity: 1,
    currency: "SAR",
    supplierId: "sup-1",
    productId: "prod-1",
    evidence: JSON.stringify({ externalProductId: "ext-1" }),
  });
}

describe("purchase price recheck", () => {
  beforeEach(() => {
    memory.box.state = { orders: [], purchases: [], requests: [], priceChanges: [], audits: [] };
    memory.box.failAuditAction = null;
    memory.box.sequence = 0;
    memory.tails.clear();
  });

  it("pauses a material price increase and writes the audit with it", async () => {
    seed();
    const result = await recheckPriceBeforeExecution({
      purchaseRequestId: "req-1",
      currentUnitCost: 150,
      actorId: "human-1",
    });
    expect(result).toMatchObject({
      priceChanged: true,
      requiresReview: true,
      request: { id: "req-1", status: "paused", totalCost: "150.00", expectedProfit: "50.00" },
    });
    expect(memory.box.state.requests[0]?.status).toBe("paused");
    expect(memory.box.state.requests[0]?.unitCost).toBe("150.00");
    expect(memory.box.state.purchases[0]?.status).toBe("paused");
    expect(memory.box.state.purchases[0]?.amount).toBe("150.00");
    expect(memory.box.state.audits.map((audit) => audit.action)).toEqual([
      "supplier.price_changed_review_required",
      "purchase.paused_price_changed",
    ]);
  });

  it("rolls the pause back when the audit write fails", async () => {
    seed();
    memory.box.failAuditAction = "purchase.paused_price_changed";
    await expect(
      recheckPriceBeforeExecution({ purchaseRequestId: "req-1", currentUnitCost: 150, actorId: "human-1" }),
    ).rejects.toThrow(/audit failed/);
    expect(memory.box.state.requests[0]).toMatchObject({ status: "approved", unitCost: "100.00", totalCost: "100.00" });
    expect(memory.box.state.purchases[0]).toMatchObject({ status: "prepared", amount: "100.00" });
    expect(memory.box.state.priceChanges).toHaveLength(0);
    expect(memory.box.state.audits).toHaveLength(0);
  });

  it("does not change a purchase whose new price does not require a pause", async () => {
    seed();
    const decrease = await recheckPriceBeforeExecution({
      purchaseRequestId: "req-1",
      currentUnitCost: 80,
      actorId: "human-1",
    });
    expect(decrease.requiresReview).toBe(false);
    expect(decrease.request?.status).toBe("approved");
    expect(memory.box.state.requests[0]?.status).toBe("approved");
    expect(memory.box.state.requests[0]?.unitCost).toBe("100.00");
    expect(memory.box.state.purchases[0]?.status).toBe("prepared");
    expect(memory.box.state.audits.some((audit) => audit.action === "purchase.paused_price_changed")).toBe(false);

    const immaterial = await recheckPriceBeforeExecution({
      purchaseRequestId: "req-1",
      currentUnitCost: 100.05,
      actorId: "human-1",
    });
    expect(immaterial).toMatchObject({ priceChanged: false, requiresReview: false });
    expect(memory.box.state.requests[0]?.unitCost).toBe("100.00");
  });

  it("lets one of two identical rechecks pause the purchase", async () => {
    seed();
    const input = { purchaseRequestId: "req-1", currentUnitCost: 150, actorId: "human-1" };
    const results = await Promise.all([
      recheckPriceBeforeExecution(input),
      recheckPriceBeforeExecution(input),
    ]);
    expect(results.filter((result) => result.requiresReview)).toHaveLength(1);
    expect(memory.box.state.requests[0]?.status).toBe("paused");
    expect(memory.box.state.requests[0]?.unitCost).toBe("150.00");
    expect(memory.box.state.purchases[0]?.amount).toBe("150.00");
    expect(memory.box.state.audits.filter((audit) => audit.action === "purchase.paused_price_changed")).toHaveLength(1);
    expect(memory.box.state.priceChanges).toHaveLength(1);
  });

  it("keeps purchase execution on its existing approval rules", async () => {
    seed();
    await recordPurchaseExecution({
      purchaseRequestId: "req-1",
      externalReference: "SUP-1",
      actorId: "human-1",
    });
    expect(memory.box.state.purchases[0]?.status).toBe("executed");
    expect(memory.box.state.requests[0]?.status).toBe("executed");
    expect(memory.box.state.orders[0]?.status).toBe("PURCHASE_COMPLETED");
    expect(memory.box.state.audits.filter((audit) => audit.action === "purchase.executed")).toHaveLength(1);

    memory.box.state = { orders: [], purchases: [], requests: [], priceChanges: [], audits: [] };
    seed();
    memory.box.state.orders[0]!.approvals = [];
    await expect(
      recordPurchaseExecution({ purchaseRequestId: "req-1", externalReference: "SUP-1", actorId: "human-1" }),
    ).rejects.toThrow(/not been approved/);
    expect(memory.box.state.purchases[0]?.status).toBe("prepared");
    expect(memory.box.state.requests[0]?.status).toBe("approved");
    expect(memory.box.state.audits).toHaveLength(0);
  });
});
