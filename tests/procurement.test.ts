import { describe, it, expect } from "vitest";
import { comparePrice, PRICE_CHANGE_THRESHOLD } from "@/lib/services/supplier-service";
import { calculatePurchaseSummary } from "@/lib/services/procurement-service";
import { parseResponse, signRequest } from "@/lib/services/alipay-client";
import { buildDeliveryEmail, QUALITY_CHECKS } from "@/lib/services/delivery-service";
import { toCsv, toXlsx } from "@/lib/services/export-service";

describe("supplier price protection", () => {
  it("detects no change when the price is the same", () => {
    const result = comparePrice(500, 500, 700);

    expect(result.changed).toBe(false);
    expect(result.requiresReview).toBe(false);
  });

  it("flags a price increase for review", () => {
    const result = comparePrice(500, 600, 700);

    expect(result.changed).toBe(true);
    expect(result.requiresReview).toBe(true);
    expect(result.previousMargin).toBe("200.00");
    expect(result.currentMargin).toBe("100.00");
    expect(result.marginDelta).toBe("-100.00");
    expect(result.changePercent).toBe("20.0000");
  });

  it("records a price decrease without requiring a review", () => {
    const result = comparePrice(500, 400, 700);

    expect(result.changed).toBe(true);
    expect(result.requiresReview).toBe(false);
    expect(result.currentMargin).toBe("300.00");
  });

  it("ignores a change below the threshold", () => {
    const result = comparePrice(500, 500 + 500 * PRICE_CHANGE_THRESHOLD * 0.5, 700);

    expect(result.changed).toBe(false);
  });
});

describe("purchase costing", () => {
  it("calculates the cost, profit and margin", () => {
    const summary = calculatePurchaseSummary({
      quantity: 3,
      unitCost: 100,
      revenueAmount: 450,
      currency: "SAR",
    });

    expect(summary.totalCost).toBe("300.00");
    expect(summary.expectedProfit).toBe("150.00");
    expect(summary.marginPercent).toBe("33.3300");
  });

  it("reports a negative margin when the cost exceeds the revenue", () => {
    const summary = calculatePurchaseSummary({
      quantity: 1,
      unitCost: 500,
      revenueAmount: 400,
      currency: "SAR",
    });

    expect(summary.expectedProfit).toBe("-100.00");
    expect(summary.marginPercent).toBe("-25.0000");
  });
});

describe("alipay response parsing", () => {
  it("reads a successful payment", () => {
    const parsed = parseResponse({
      result: { resultStatus: "S" },
      paymentStatus: "SUCCESS",
      paymentId: "2026045123",
    });

    expect(parsed.resultStatus).toBe("S");
    expect(parsed.paymentStatus).toBe("SUCCESS");
    expect(parsed.alipayPaymentId).toBe("2026045123");
  });

  it("treats an unknown result as uncertain, never as a failure", () => {
    const parsed = parseResponse({ result: { resultStatus: "U" } });

    expect(parsed.resultStatus).toBe("U");
    expect(parsed.paymentStatus).toBeNull();
  });

  it("treats a missing result as uncertain", () => {
    expect(parseResponse({}).resultStatus).toBe("U");
    expect(parseResponse(null).resultStatus).toBe("U");
  });

  it("signs a request deterministically", () => {
    // A throwaway key, so the test exercises the signing path without
    // needing a real credential.
    const { generateKeyPairSync } = require("node:crypto") as typeof import("node:crypto");
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });

    const credentials = {
      privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
      merchantAccountId: "test-merchant",
    };

    const first = signRequest({ b: "2", a: "1" }, credentials);
    const second = signRequest({ b: "2", a: "1" }, credentials);

    expect(first).toBe(second);
    expect(first.length).toBeGreaterThan(0);
  });
});

describe("delivery email", () => {
  it("includes the product, order, code, instructions and support", () => {
    const { subject, body } = buildDeliveryEmail({
      customerName: "Aisha Buyer",
      orderReference: "NX-2026-000001",
      productName: "Studio Suite",
      codes: ["ABCD-1234-EFGH"],
      activationInstructions: "Go to the product site and enter the code.",
      supportContact: "support@example.com",
    });

    expect(subject).toContain("NX-2026-000001");
    expect(body).toContain("Aisha Buyer");
    expect(body).toContain("Studio Suite");
    expect(body).toContain("NX-2026-000001");
    expect(body).toContain("ABCD-1234-EFGH");
    expect(body).toContain("Go to the product site");
    expect(body).toContain("support@example.com");
  });

  it("lists every code when there is more than one", () => {
    const { body } = buildDeliveryEmail({
      customerName: "Buyer",
      orderReference: "NX-1",
      productName: "Suite",
      codes: ["CODE-AAA", "CODE-BBB"],
      activationInstructions: null,
      supportContact: null,
    });

    expect(body).toContain("CODE-AAA");
    expect(body).toContain("CODE-BBB");
  });
});

describe("quality checks", () => {
  it("covers every required check", () => {
    const keys = QUALITY_CHECKS.map((check) => check.key);

    expect(keys).toEqual([
      "correct_product",
      "correct_order",
      "code_completeness",
      "duplicate_code",
      "purchase_evidence",
      "activation_instructions",
      "delivery_destination",
    ]);
  });
});

describe("report exports", () => {
  const rows = [
    { metric: "Total sales", value: 1000 },
    { metric: "Net profit", value: 250 },
  ];

  const columns = [
    { header: "Metric", value: (row: (typeof rows)[number]) => String(row.metric) },
    { header: "Value", value: (row: (typeof rows)[number]) => Number(row.value) },
  ];

  it("builds a CSV with a header row", () => {
    const csv = toCsv({ filename: "test", columns, rows });

    expect(csv).toContain("Metric,Value");
    expect(csv).toContain("Total sales,1000");
    expect(csv.split("\r\n")).toHaveLength(3);
  });

  it("neutralises a formula injection", () => {
    const csv = toCsv({
      filename: "test",
      columns: [{ header: "Note", value: () => "=1+1" }],
      rows: [{ note: "=1+1" }],
    });

    expect(csv).toContain("'=1+1");
    expect(csv).not.toMatch(/,=1\+1/);
  });

  it("quotes a value containing a comma", () => {
    const csv = toCsv({
      filename: "test",
      columns: [{ header: "Name", value: () => "Smith, John" }],
      rows: [{ name: "x" }],
    });

    expect(csv).toContain('"Smith, John"');
  });

  it("builds a real XLSX archive", () => {
    const buffer = toXlsx({ filename: "test", columns, rows });

    // A ZIP archive starts with the local file header signature.
    expect(buffer.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    expect(buffer.length).toBeGreaterThan(0);
  });
});
