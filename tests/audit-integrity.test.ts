import { beforeEach, describe, expect, it, vi } from "vitest";

/** A PNG header long enough for receipt inspection, plus a distinct marker. */
function receiptPng(marker: string): Buffer {
  const header = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(header, 0);
  Buffer.from("IHDR").copy(header, 12);
  return Buffer.concat([header, Buffer.from(marker)]);
}

interface OrderRow {
  id: string;
  status: string;
  reference: string;
  totalAmount: string;
  expectedAmount: string | null;
  currency: string;
  approvals: Array<{ stage: string; status: string; actorId: string | null }>;
  items: Array<{ productId: string; unitPrice: string; quantity: number }>;
}

interface PaymentRow {
  id: string;
  orderId: string;
  status: string;
  amount: string;
  currency: string;
  transferReference: string | null;
}

interface ReceiptRow {
  id: string;
  paymentId: string;
  orderId: string;
  checksum: string;
  filename: string;
  storagePath: string;
  sizeBytes: number;
}

interface PurchaseRow {
  id: string;
  orderId: string;
  productId: string | null;
  status: string;
}

interface RequestRow {
  id: string;
  orderId: string;
  purchaseId: string;
  productId: string | null;
  status: string;
}

interface BatchRow {
  id: string;
  fileHash: string;
  filename: string;
  createdAt: Date;
  importedCount: number;
  duplicateCount: number;
}

interface BankRow {
  id: string;
  importBatchId: string;
  transactionReference: string | null;
  amount: string;
  currency: string;
  direction: string;
  status: string;
  accountIdentifier: string | null;
  transferReference: string | null;
  valueDate: Date | null;
  counterparty: string | null;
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
  receipts: ReceiptRow[];
  purchases: PurchaseRow[];
  requests: RequestRow[];
  batches: BatchRow[];
  banks: BankRow[];
  audits: AuditRow[];
}

const memory = vi.hoisted(() => {
  const box: { state: MemoryState; failAuditAction: string | null; sequence: number } = {
    state: {
      orders: [],
      payments: [],
      receipts: [],
      purchases: [],
      requests: [],
      batches: [],
      banks: [],
      audits: [],
    },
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
          const order = box.state.orders.find((row) => row.id === args.where.id);
          if (!order) return null;
          return {
            ...order,
            payments: box.state.payments.filter((payment) => payment.orderId === order.id),
          };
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
          return box.state.payments.find((row) => row.id === args.where.id) ?? null;
        },
        async findFirst(args: { where: { orderId?: string; transferReference?: string } }) {
          return (
            box.state.payments.find(
              (row) =>
                (args.where.orderId == null || row.orderId === args.where.orderId) &&
                (args.where.transferReference == null || row.transferReference === args.where.transferReference),
            ) ?? null
          );
        },
        async update(args: { where: { id: string }; data: Partial<PaymentRow> }) {
          const payment = box.state.payments.find((row) => row.id === args.where.id);
          if (!payment) throw new Error("missing payment");
          Object.assign(payment, args.data);
          return payment;
        },
      },
      paymentReceipt: {
        async findFirst(args: { where: { paymentId: string; checksum: string } }) {
          return (
            box.state.receipts.find(
              (row) => row.paymentId === args.where.paymentId && row.checksum === args.where.checksum,
            ) ?? null
          );
        },
        async create(args: { data: Omit<ReceiptRow, "id"> }) {
          const row: ReceiptRow = { id: nextId("rcpt"), ...args.data };
          box.state.receipts.push(row);
          return row;
        },
      },
      purchase: {
        async create(args: { data: { orderId: string; productId?: string | null; status: string } }) {
          const row: PurchaseRow = {
            id: nextId("pur"),
            orderId: args.data.orderId,
            productId: args.data.productId ?? null,
            status: args.data.status,
          };
          box.state.purchases.push(row);
          return row;
        },
      },
      purchaseRequest: {
        async create(args: { data: { orderId: string; purchaseId: string; productId?: string | null; status: string } }) {
          const row: RequestRow = {
            id: nextId("req"),
            orderId: args.data.orderId,
            purchaseId: args.data.purchaseId,
            productId: args.data.productId ?? null,
            status: args.data.status,
          };
          box.state.requests.push(row);
          return row;
        },
      },
      importBatch: {
        async findUnique(args: { where: { fileHash: string } }) {
          return box.state.batches.find((row) => row.fileHash === args.where.fileHash) ?? null;
        },
        async create(args: { data: { fileHash: string; filename: string } }) {
          const row: BatchRow = {
            id: nextId("batch"),
            fileHash: args.data.fileHash,
            filename: args.data.filename,
            createdAt: new Date("2026-11-29T00:00:00.000Z"),
            importedCount: 0,
            duplicateCount: 0,
          };
          box.state.batches.push(row);
          return row;
        },
        async update(args: { where: { id: string }; data: Partial<BatchRow> }) {
          const batch = box.state.batches.find((row) => row.id === args.where.id);
          if (!batch) throw new Error("missing batch");
          Object.assign(batch, args.data);
          return batch;
        },
      },
      bankTransaction: {
        async findMany() {
          return box.state.banks;
        },
        async create(args: { data: Omit<BankRow, "id"> }) {
          const row: BankRow = { id: nextId("bank"), ...args.data };
          box.state.banks.push(row);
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
    async $transaction(
      run: (tx: ReturnType<typeof models> & {
        $executeRaw: (strings: TemplateStringsArray) => Promise<number>;
        $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown[]>;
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
        async $queryRaw(strings: TemplateStringsArray, ...values: unknown[]): Promise<unknown[]> {
          const sql = Array.from(strings).join(" ");
          const id = String(values[0]);
          if (sql.includes('"Order"') && sql.includes("FOR UPDATE")) {
            release = await acquire(`order:${id}`);
            snapshot ??= structuredClone(box.state);
            return box.state.orders.some((order) => order.id === id) ? [{ id }] : [];
          }
          if (sql.includes("lo_from_bytea")) {
            return [{ oid: String(1000 + box.state.receipts.length) }];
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

const notify = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("@/lib/prisma", () => ({ prisma: memory.prisma }));
vi.mock("@/lib/services/notification-service", () => ({
  notifyAdministrator: notify,
}));

import { attachReceipt, submitTransferReport } from "@/lib/services/payment-service";
import { createPurchaseRequest } from "@/lib/services/procurement-service";
import { importStatement } from "@/lib/services/statement-service";

function emptyState(): MemoryState {
  return {
    orders: [],
    payments: [],
    receipts: [],
    purchases: [],
    requests: [],
    batches: [],
    banks: [],
    audits: [],
  };
}

function seedOrder(): void {
  memory.box.state.orders.push({
    id: "ord-1",
    status: "AWAITING_CUSTOMER_PAYMENT",
    reference: "NAX-1",
    totalAmount: "80.00",
    expectedAmount: "80.00",
    currency: "SAR",
    approvals: [],
    items: [{ productId: "prod-1", unitPrice: "80.00", quantity: 1 }],
  });
  memory.box.state.payments.push({
    id: "pay-1",
    orderId: "ord-1",
    status: "UNPAID",
    amount: "0.00",
    currency: "SAR",
    transferReference: null,
  });
}

const STATEMENT = [
  "date,amount,currency,direction,transactionreference,account",
  "2026-01-02,100.00,SAR,credit,TX-1,SA-SECRET-999",
  "2026-01-02,not-money,SAR,credit,TX-2,SA-SECRET-999",
].join("\n");

describe("remaining audit integrity", () => {
  beforeEach(() => {
    memory.box.state = emptyState();
    memory.box.failAuditAction = null;
    memory.box.sequence = 0;
    memory.tails.clear();
    notify.mockReset();
    notify.mockResolvedValue(undefined);
  });

  it("records a transfer report and its audits in one transaction", async () => {
    seedOrder();
    const result = await submitTransferReport({
      orderId: "ord-1",
      provider: "urpay",
      amount: 80,
      transferReference: "REF-1",
    });
    expect(result).toEqual({ paymentId: "pay-1" });
    expect(memory.box.state.payments[0]?.status).toBe("RECEIPT_UPLOADED");
    expect(memory.box.state.orders[0]?.status).toBe("TRANSFER_REPORTED");
    expect(memory.box.state.audits.map((audit) => audit.action)).toEqual([
      "payment.awaiting_transfer",
      "payment.transfer_reported",
      "order.status_changed",
    ]);
    expect(memory.box.state.audits.some((audit) => audit.detail.includes("SA-SECRET"))).toBe(false);
  });

  it("rolls the transfer report back when the audit write fails", async () => {
    seedOrder();
    memory.box.failAuditAction = "payment.transfer_reported";
    await expect(
      submitTransferReport({
        orderId: "ord-1",
        provider: "urpay",
        amount: 80,
        transferReference: "REF-1",
      }),
    ).rejects.toThrow(/audit failed/);
    expect(memory.box.state.payments[0]?.status).toBe("UNPAID");
    expect(memory.box.state.orders[0]?.status).toBe("AWAITING_CUSTOMER_PAYMENT");
    expect(memory.box.state.audits).toHaveLength(0);
  });

  it("accepts one of two identical transfer reports", async () => {
    seedOrder();
    const input = {
      orderId: "ord-1",
      provider: "urpay" as const,
      amount: 80,
      transferReference: "REF-1",
    };
    const results = await Promise.all([submitTransferReport(input), submitTransferReport(input)]);
    expect(results.every((result) => result.paymentId === "pay-1")).toBe(true);
    expect(memory.box.state.audits.filter((audit) => audit.action === "payment.transfer_reported")).toHaveLength(1);
    expect(memory.box.state.payments[0]?.status).toBe("RECEIPT_UPLOADED");
  });

  it("keeps a committed transfer report when the notification fails", async () => {
    seedOrder();
    notify.mockRejectedValue(new Error("notify failed"));
    await expect(
      submitTransferReport({
        orderId: "ord-1",
        provider: "urpay",
        amount: 80,
        transferReference: "REF-1",
      }),
    ).resolves.toEqual({ paymentId: "pay-1" });
    expect(memory.box.state.payments[0]?.status).toBe("RECEIPT_UPLOADED");
    expect(memory.box.state.audits.some((audit) => audit.action === "payment.transfer_reported")).toBe(true);
  });

  it("stores a receipt with its audit and keeps the earlier receipt when a replacement audit fails", async () => {
    seedOrder();
    const firstBytes = receiptPng("SECRET-BYTES-first");
    const secondBytes = receiptPng("SECRET-BYTES-second");
    const first = await attachReceipt("pay-1", {
      buffer: firstBytes,
      filename: "first.png",
      contentType: "image/png",
    });
    await expect(
      attachReceipt("pay-1", {
        buffer: firstBytes,
        filename: "first.png",
        contentType: "image/png",
      }),
    ).resolves.toEqual({ receiptId: first.receiptId });
    expect(memory.box.state.receipts).toHaveLength(1);

    memory.box.failAuditAction = "payment.receipt_uploaded";
    await expect(
      attachReceipt("pay-1", {
        buffer: secondBytes,
        filename: "second.png",
        contentType: "image/png",
      }),
    ).rejects.toThrow(/audit failed/);
    expect(memory.box.state.receipts.map((receipt) => receipt.id)).toEqual([first.receiptId]);
    expect(memory.box.state.audits.some((audit) => audit.detail.includes("SECRET-BYTES"))).toBe(false);
    expect(memory.box.state.receipts[0]?.storagePath).toMatch(/^pglo:\d+$/);
  });

  it("creates a purchase request, its audit and the approval status together", async () => {
    seedOrder();
    memory.box.state.orders[0]!.status = "PAYMENT_APPROVED";
    memory.box.state.orders[0]!.approvals = [
      { stage: "payment_approval", status: "approved", actorId: "human-1" },
    ];
    memory.box.state.orders[0]!.items.push({ productId: "prod-2", unitPrice: "30.00", quantity: 1 });

    const created = await createPurchaseRequest({
      orderId: "ord-1",
      supplierId: "sup-1",
      productId: "prod-1",
      quantity: 1,
      unitCost: 40,
      externalProductId: "ext-1",
      requestedById: "human-1",
    });
    expect(created.summary.totalCost).toBe("40.00");
    expect(created.summary.expectedProfit).toBe("40.00");
    expect(memory.box.state.orders[0]?.status).toBe("AWAITING_PURCHASE_APPROVAL");
    expect(memory.box.state.requests).toHaveLength(1);
    expect(memory.box.state.audits.some((audit) => audit.action === "purchase.requested")).toBe(true);

    const second = await createPurchaseRequest({
      orderId: "ord-1",
      supplierId: "sup-1",
      productId: "prod-2",
      quantity: 1,
      unitCost: 10,
      externalProductId: "ext-2",
      requestedById: "human-1",
    });
    expect(second.requestId).not.toBe(created.requestId);
    expect(memory.box.state.requests).toHaveLength(2);
  });

  it("rolls a purchase request back when its audit write fails", async () => {
    seedOrder();
    memory.box.state.orders[0]!.status = "PAYMENT_APPROVED";
    memory.box.state.orders[0]!.approvals = [
      { stage: "payment_approval", status: "approved", actorId: "human-1" },
    ];
    memory.box.failAuditAction = "purchase.requested";
    await expect(
      createPurchaseRequest({
        orderId: "ord-1",
        supplierId: "sup-1",
        productId: "prod-1",
        quantity: 1,
        unitCost: 40,
        externalProductId: "ext-1",
      }),
    ).rejects.toThrow(/audit failed/);
    expect(memory.box.state.requests).toHaveLength(0);
    expect(memory.box.state.purchases).toHaveLength(0);
    expect(memory.box.state.orders[0]?.status).toBe("PAYMENT_APPROVED");
  });

  it("does not create a purchase request without payment approval", async () => {
    seedOrder();
    memory.box.state.orders[0]!.status = "PAYMENT_APPROVED";
    await expect(
      createPurchaseRequest({
        orderId: "ord-1",
        supplierId: "sup-1",
        productId: "prod-1",
        quantity: 1,
        unitCost: 40,
        externalProductId: "ext-1",
      }),
    ).rejects.toThrow(/has not been approved/);
    expect(memory.box.state.requests).toHaveLength(0);
  });

  it("imports a statement and its audit together, and keeps unreadable rows out", async () => {
    const result = await importStatement(STATEMENT, "statement.csv", "human-1");
    expect(result.imported).toBe(1);
    expect(result.errors).toHaveLength(1);
    expect(memory.box.state.batches).toHaveLength(1);
    expect(memory.box.state.banks).toHaveLength(1);
    expect(memory.box.state.banks[0]?.amount).toBe("100.00");
    expect(memory.box.state.banks[0]?.accountIdentifier).toBe("SA-SECRET-999");
    const audit = memory.box.state.audits.find((row) => row.action === "statement.imported");
    expect(audit?.detail).not.toContain("SA-SECRET-999");
    expect(audit?.detail).not.toContain("not-money");

    await expect(importStatement(STATEMENT, "statement.csv", "human-1")).rejects.toThrow(/already been imported/);
    expect(memory.box.state.batches).toHaveLength(1);

    const other = [
      "date,amount,currency,direction,transactionreference,account",
      "2026-01-03,100.00,SAR,credit,TX-1,SA-SECRET-999",
    ].join("\n");
    const duplicate = await importStatement(other, "other.csv", "human-1");
    expect(duplicate.duplicates).toBe(1);
    expect(duplicate.imported).toBe(0);
  });

  it("rolls a statement import back when its audit write fails", async () => {
    memory.box.failAuditAction = "statement.imported";
    await expect(importStatement(STATEMENT, "statement.csv", "human-1")).rejects.toThrow(/audit failed/);
    expect(memory.box.state.batches).toHaveLength(0);
    expect(memory.box.state.banks).toHaveLength(0);
    expect(memory.box.state.audits).toHaveLength(0);
  });
});
