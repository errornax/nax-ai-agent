/**
 * A financial verification harness for the audit.
 *
 * It exercises the pure calculation functions — purchase costing, price
 * comparison, reconciliation and the CSV export — against known inputs,
 * and compares the results with hand-computed expectations.
 *
 * It writes nothing: every function it calls is a pure function, so it
 * cannot alter any database. Run it with:
 *
 *   npx tsx scripts/audit-finance.ts
 */

import { calculatePurchaseSummary } from "../src/lib/services/procurement-service";
import { comparePrice } from "../src/lib/services/supplier-service";
import { reconcile } from "../src/lib/workflow/reconciliation";
import { toCsv } from "../src/lib/services/export-service";

let failures = 0;

function check(label: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  const ok = a === e;

  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) {
    console.log(`        expected ${e}`);
    console.log(`        actual   ${a}`);
  }
}

console.log("=== PURCHASE COSTING ===");

check(
  "2 x 60 cost vs 100 revenue",
  calculatePurchaseSummary({
    quantity: 2,
    unitCost: 60,
    revenueAmount: 100,
    currency: "SAR",
  }),
  {
    quantity: 2,
    unitCost: 60,
    totalCost: 120,
    revenueAmount: 100,
    expectedProfit: -20,
    marginPercent: -20,
    currency: "SAR",
  },
);

check(
  "3 x 19.99 rounds to 59.97",
  calculatePurchaseSummary({
    quantity: 3,
    unitCost: 19.99,
    revenueAmount: 100,
    currency: "SAR",
  }).totalCost,
  59.97,
);

check(
  "zero revenue yields zero margin, not NaN",
  calculatePurchaseSummary({
    quantity: 1,
    unitCost: 50,
    revenueAmount: 0,
    currency: "SAR",
  }).marginPercent,
  0,
);

check(
  "negative margin is reported as negative",
  calculatePurchaseSummary({
    quantity: 1,
    unitCost: 150,
    revenueAmount: 100,
    currency: "SAR",
  }).expectedProfit,
  -50,
);

console.log("\n=== PRICE CHANGE DETECTION ===");

check(
  "0.25 SAR change on 500 SAR is not material",
  comparePrice(500, 500.25, 1000).changed,
  false,
);

check(
  "5% change is material",
  comparePrice(500, 525, 1000).changed,
  true,
);

check(
  "price drop is detected",
  comparePrice(500, 475, 1000).changed,
  true,
);

console.log("\n=== RECONCILIATION ===");

const proposals = reconcile(
  [
    {
      id: "t1",
      amount: 100,
      currency: "SAR",
      direction: "CREDIT",
      transactionReference: "TX-1",
      valueDate: new Date("2026-01-01"),
      status: "UNMATCHED",
    },
    {
      id: "t2",
      amount: 250,
      currency: "SAR",
      direction: "CREDIT",
      transactionReference: "TX-2",
      valueDate: new Date("2026-01-02"),
      status: "UNMATCHED",
    },
  ],
  [
    {
      paymentId: "p1",
      orderId: "o1",
      orderReference: "NX-1",
      expectedAmount: 100,
      currency: "SAR",
      transferReference: "TX-1",
      paymentStatus: "UNDER_VERIFICATION",
    },
    {
      paymentId: "p2",
      orderId: "o2",
      orderReference: "NX-2",
      expectedAmount: 250,
      currency: "SAR",
      transferReference: "TX-2",
      paymentStatus: "UNDER_VERIFICATION",
    },
  ],
);

check("both transactions are proposed as matched", proposals.length, 2);
check(
  "every proposal is a match",
  proposals.every((proposal) => proposal.status === "MATCHED"),
  true,
);

// An amount that does not match any payment must not be silently matched.
const mismatchProposals = reconcile(
  [
    {
      id: "t3",
      amount: 999,
      currency: "SAR",
      direction: "CREDIT",
      transactionReference: "TX-3",
      valueDate: new Date("2026-01-03"),
      status: "UNMATCHED",
    },
  ],
  [
    {
      paymentId: "p1",
      orderId: "o1",
      orderReference: "NX-1",
      expectedAmount: 100,
      currency: "SAR",
      transferReference: "TX-1",
      paymentStatus: "UNDER_VERIFICATION",
    },
  ],
);

check(
  "an unmatched amount is not matched",
  mismatchProposals.every((proposal) => proposal.status !== "MATCHED"),
  true,
);

console.log("\n=== CSV EXPORT SAFETY ===");

const csv = toCsv({
  filename: "audit.csv",
  columns: [
    { header: "Product", value: (row: { name: string }) => row.name },
    { header: "Total", value: (row: { total: string }) => row.total },
  ],
  rows: [
    { name: "Product", total: "100" },
    { name: "=cmd|'/c calc'!A0", total: "1" },
    { name: 'Has "quotes"', total: "2" },
  ],
});

check("formula-injection is neutralised", csv.includes("'=cmd"), true);
check("quotes are escaped", csv.includes('""'), true);
check("a header row is written", csv.split("\r\n")[0], "Product,Total");

console.log(`\n=== ${failures === 0 ? "ALL FINANCIAL CHECKS PASSED" : `${failures} CHECK(S) FAILED`} ===`);

process.exit(failures === 0 ? 0 : 1);
