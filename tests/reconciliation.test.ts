import { describe, it, expect } from "vitest";
import {
  reconcile,
  isDuplicateTransaction,
  detectMismatch,
  type ReconciliationCandidate,
  type ReconciliationTransaction,
} from "@/lib/workflow/reconciliation";
import {
  parseStatement,
  parseCsv,
  hashStatement,
  amountsAgree,
  StatementParseError,
} from "@/lib/workflow/statement-parser";

function candidate(overrides: Partial<ReconciliationCandidate> = {}): ReconciliationCandidate {
  return {
    paymentId: "pay-1",
    orderId: "order-1",
    orderReference: "NX-2026-000001",
    expectedAmount: 500,
    currency: "SAR",
    transferReference: "REF12345",
    customerEmail: "buyer@example.com",
    customerName: "Aisha Buyer",
    transferDate: new Date("2026-03-10T09:00:00Z"),
    paymentStatus: "AWAITING_TRANSFER",
    ...overrides,
  };
}

function transaction(overrides: Partial<ReconciliationTransaction> = {}): ReconciliationTransaction {
  return {
    id: "txn-1",
    transactionReference: "BANK-9",
    accountIdentifier: "SA00",
    amount: 500,
    currency: "SAR",
    direction: "credit",
    valueDate: new Date("2026-03-10T12:00:00Z"),
    counterparty: "Aisha Buyer",
    transferReference: "REF12345",
    status: "UNMATCHED",
    ...overrides,
  };
}

describe("bank reconciliation", () => {
  it("matches on amount plus a matching transfer reference", () => {
    const proposals = reconcile([transaction()], [candidate()]);

    expect(proposals).toHaveLength(1);
    expect(proposals[0].status).toBe("MATCHED");
    expect(proposals[0].matchedPaymentId).toBe("pay-1");
    expect(proposals[0].signals).toContain("transfer_reference_match");
  });

  it("refuses to match on amount alone", () => {
    const proposals = reconcile(
      [transaction({ transferReference: null })],
      [candidate({ transferReference: "REF12345" })],
    );

    expect(proposals[0].status).toBe("NEEDS_REVIEW");
    expect(proposals[0].matchedPaymentId).toBeNull();
    expect(proposals[0].anomalyReason).toBe("amount_matched_without_reference");
  });

  it("flags an ambiguous amount match rather than guessing", () => {
    const proposals = reconcile(
      [transaction({ transferReference: null })],
      [
        candidate({ paymentId: "pay-1", orderId: "order-1" }),
        candidate({ paymentId: "pay-2", orderId: "order-2", orderReference: "NX-2026-000002" }),
      ],
    );

    expect(proposals[0].status).toBe("NEEDS_REVIEW");
    expect(proposals[0].matchedPaymentId).toBeNull();
    expect(proposals[0].anomalyReason).toBe("ambiguous_amount_match");
  });

  it("never matches a debit against an expected payment", () => {
    const proposals = reconcile([transaction({ direction: "debit" })], [candidate()]);

    expect(proposals[0].status).toBe("UNMATCHED");
    expect(proposals[0].matchedPaymentId).toBeUndefined();
  });

  it("never matches a currency mismatch", () => {
    const proposals = reconcile([transaction({ currency: "USD" })], [candidate()]);

    expect(proposals[0].status).toBe("UNMATCHED");
  });

  it("never matches a payment that is already approved or rejected", () => {
    for (const status of ["ADMIN_APPROVED", "PAYMENT_VERIFIED", "REJECTED", "REFUNDED"]) {
      const proposals = reconcile([transaction()], [candidate({ paymentStatus: status })]);
      expect(proposals[0].status, status).toBe("UNMATCHED");
    }
  });

  it("leaves already-matched transactions alone", () => {
    const proposals = reconcile([transaction({ status: "MATCHED" })], [candidate()]);

    expect(proposals).toHaveLength(0);
  });

  it("rejects a transaction whose date falls outside the window", () => {
    const proposals = reconcile(
      [
        transaction({
          transferReference: null,
          valueDate: new Date("2026-04-30T12:00:00Z"),
        }),
      ],
      [candidate()],
    );

    expect(proposals[0].status).toBe("NEEDS_REVIEW");
    expect(proposals[0].signals).toContain("date_outside_window");
  });

  it("detects a duplicate by bank reference", () => {
    const existing = [transaction({ id: "txn-existing" })];
    const duplicate = transaction({ id: "txn-new" });

    expect(isDuplicateTransaction(duplicate, existing)).toBe(true);
  });

  it("detects a duplicate by amount, date and counterparty", () => {
    const existing = [transaction({ id: "txn-existing", transactionReference: null })];
    const duplicate = transaction({ id: "txn-new", transactionReference: null });

    expect(isDuplicateTransaction(duplicate, existing)).toBe(true);
  });

  it("does not treat a different transaction as a duplicate", () => {
    const existing = [transaction({ id: "txn-existing", amount: 999 })];
    const other = transaction({ id: "txn-new", transactionReference: "BANK-OTHER" });

    expect(isDuplicateTransaction(other, existing)).toBe(false);
  });

  it("detects a mismatch and reports the difference", () => {
    const result = detectMismatch(400, 500);

    expect(result.mismatch).toBe(true);
    expect(result.delta).toBe("-100.00");
    expect(result.percent).toBe("-20.0000");
  });

  it("treats a matching amount as no mismatch", () => {
    expect(detectMismatch(500, 500).mismatch).toBe(false);
    expect(detectMismatch(500.005, 500).mismatch).toBe(false);
  });
});

describe("statement parsing", () => {
  it("reads a CSV with quoted fields and embedded commas", () => {
    const rows = parseCsv('a,b,c\n1,"two, with comma","three"\n');

    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual(["1", "two, with comma", "three"]);
  });

  it("handles escaped quotes", () => {
    const rows = parseCsv('a\n"he said ""hi"""\n');

    expect(rows[1][0]).toBe('he said "hi"');
  });

  it("parses a statement with aliased column names", () => {
    const csv = [
      "Transaction ID,Date,Amount,Type,Description,Reference",
      "BANK-1,10/03/2026,500.00,Credit,Payment from customer,REF12345",
    ].join("\n");

    const result = parseStatement(csv);

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].amount).toBe(500);
    expect(result.rows[0].direction).toBe("credit");
    expect(result.rows[0].currency).toBe("SAR");
    expect(result.rows[0].transactionReference).toBe("BANK-1");
    expect(result.rows[0].transferReference).toBe("REF12345");
    expect(result.rows[0].valueDate?.getUTCFullYear()).toBe(2026);
  });

  it("reports a row it cannot read rather than coercing it", () => {
    const csv = ["Amount,Reference", "not-a-number,REF1"].join("\n");

    const result = parseStatement(csv);

    expect(result.rows).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].row).toBe(2);
  });

  it("refuses a statement with no amount column", () => {
    expect(() => parseStatement("Date,Reference\n10/03/2026,REF1")).toThrow(StatementParseError);
  });

  it("refuses an empty statement", () => {
    expect(() => parseStatement("")).toThrow(StatementParseError);
  });

  it("treats a negative amount as a debit", () => {
    const csv = ["Amount", "-120.50"].join("\n");
    const result = parseStatement(csv);

    expect(result.rows[0].direction).toBe("debit");
    expect(result.rows[0].amount).toBe(120.5);
  });

  it("produces a stable hash for duplicate-import detection", () => {
    expect(hashStatement("a,b\n1,2")).toBe(hashStatement("a,b\n1,2"));
    expect(hashStatement("a,b\n1,2")).not.toBe(hashStatement("a,b\n1,3"));
  });

  it("compares amounts within tolerance", () => {
    expect(amountsAgree(500, 500)).toBe(true);
    expect(amountsAgree(500.01, 500)).toBe(true);
    expect(amountsAgree(510, 500)).toBe(false);
  });
});
