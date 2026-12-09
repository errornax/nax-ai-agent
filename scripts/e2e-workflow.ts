/**
 * The end-to-end workflow test.
 *
 * This drives the whole business workflow against the real database, from a
 * customer order through to the delivery email, exercising every milestone's
 * services in the order they actually run.
 *
 * It creates its own customer, order and products, and cleans up after
 * itself. It makes NO real purchase and NO real payment — the supplier
 * purchase is simulated by recording the reference that a human-assisted
 * checkout would have returned.
 *
 * Run it with: npx tsx scripts/e2e-workflow.ts
 */

import { PrismaClient } from "@/generated/prisma";
import { createOrder, transitionOrder, validateOrder, generateOrderReference } from "../src/lib/services/order-service";
import { submitTransferReport, verifyPayment, beginVerification } from "../src/lib/services/payment-service";
import { recordDecision } from "../src/lib/services/approval-service";
import { createPurchaseRequest, recordPurchaseExecution } from "../src/lib/services/procurement-service";
import { recordInspection, recordActivationCode, prepareDelivery, recordDeliveryOutcome } from "../src/lib/services/delivery-service";
import { recordSnapshot } from "../src/lib/services/supplier-service";
import { financialSummary, productProfitability } from "../src/lib/services/reporting-service";
import { toCsv } from "../src/lib/services/export-service";

const prisma = new PrismaClient();

const SUPPLIER_ID = "default-supplier";

async function main() {
  console.log("=== NEXUS end-to-end workflow test ===\n");

  // A temporary product to sell.
  const product = await prisma.product.create({
    data: {
      supplierId: SUPPLIER_ID,
      name: "E2E Test Product",
      sku: `E2E-${Date.now()}`,
      category: "Test",
      unitPrice: 60,
      currency: "SAR",
      durationDays: 30,
      maxConcurrentSessions: 1,
    },
  });

  // The administrator, acting as the employee who records each step.
  const admin = await prisma.user.findFirst({
    where: { role: { name: "SUPER_ADMIN" }, employeeId: { not: null } },
    include: { employee: true },
  });

  if (!admin?.employee) {
    throw new Error(
      "No SUPER_ADMIN account is linked to an employee record. Run: npx tsx scripts/link-employee.ts --email=admin@nexus.ai --role=ceo",
    );
  }

  const employeeId = admin.employee.id;

  // --- Step 1: the customer places an order --------------------------------
  console.log("1. Customer places an order");
  const order = await createOrder({
    customer: {
      name: "E2E Test Customer",
      email: `e2e-${Date.now()}@example.test`,
      phone: "+966500000000",
    },
    items: [{ productId: product.id, name: product.name, quantity: 1, unitPrice: 100 }],
    currency: "SAR",
    paymentProvider: "al_rajhi",
    notes: "End-to-end workflow test",
  });

  const orderRecord = await prisma.order.findUniqueOrThrow({
    where: { id: order.id },
    include: { payments: true },
  });

  console.log(
    `   order ${order.reference} — ${orderRecord.status} — ${orderRecord.totalAmount} ${orderRecord.currency} — payment ${orderRecord.payments[0]?.status}`,
  );

  // --- Step 2: the customer reports their transfer -------------------------
  console.log("2. Customer operations validates the order");
  await validateOrder(order.id, employeeId);

  const validated = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
  console.log(`   order — ${validated.status}`);

  console.log("3. Customer reports the transfer");
  const report = await submitTransferReport({
    orderId: order.id,
    provider: "al_rajhi",
    amount: 100,
    transferReference: `E2E-REF-${Date.now()}`,
    transferDate: new Date(),
  });
  console.log(`   payment ${report.paymentId} reported`);

  // --- Step 3: the payment is verified -------------------------------------
  console.log("3. The payment is verified against the bank record");
  await beginVerification(report.paymentId, employeeId);
  await verifyPayment(report.paymentId, {
    gatewayReference: `GATEWAY-${Date.now()}`,
    verificationMethod: "bank_statement_match",
    actorId: employeeId,
  });

  const afterVerify = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
  console.log(`   order — ${afterVerify.status}`);

  // --- Step 4: the administrator approves the payment ----------------------
  console.log("4. The administrator approves the payment");
  await recordDecision({
    orderId: order.id,
    stage: "payment_approval",
    decision: "approve",
    actorId: employeeId,
    actorRole: "SUPER_ADMIN",
    reason: "End-to-end test approval",
  });

  const afterApproval = await prisma.order.findUniqueOrThrow({
    where: { id: order.id },
    include: { approvals: true },
  });
  console.log(
    `   order — ${afterApproval.status} — approvals: ${afterApproval.approvals.map((a) => `${a.stage}:${a.status}`).join(", ")}`,
  );

  // --- Step 5: the supplier catalogue is captured --------------------------
  console.log("5. The supplier catalogue is captured");
  const snapshot = await recordSnapshot({
    supplierId: SUPPLIER_ID,
    externalProductId: product.sku,
    productName: product.name,
    price: 60,
    currency: "SAR",
    stockStatus: "in_stock",
    source: "manual_assisted",
    checkedById: employeeId,
    evidence: { url: "https://wzyp.cn/shop/jistai", note: "end-to-end test capture" },
  });
  console.log(`   snapshot ${snapshot.id} — ${snapshot.price} ${snapshot.currency}`);

  // --- Step 6: a purchase request is raised -------------------------------
  console.log("6. A purchase request is raised");
  const purchaseRequest = await createPurchaseRequest({
    orderId: order.id,
    supplierId: SUPPLIER_ID,
    productId: product.id,
    quantity: 1,
    unitCost: 60,
    currency: "SAR",
    externalProductId: product.sku,
    rationale: "End-to-end test purchase",
    requestedById: employeeId,
  });
  console.log(
    `   request ${purchaseRequest.requestId} — cost ${purchaseRequest.summary.totalCost} — profit ${purchaseRequest.summary.expectedProfit} — margin ${purchaseRequest.summary.marginPercent}%`,
  );

  // --- Step 7: the administrator approves the purchase ---------------------
  console.log("7. The administrator approves the purchase");
  await recordDecision({
    orderId: order.id,
    stage: "purchase_approval",
    decision: "approve",
    actorId: employeeId,
    actorRole: "SUPER_ADMIN",
    reason: "End-to-end test approval",
  });

  // --- Step 8: the purchase is executed and the reference recorded ---------
  console.log("8. The purchase is executed (human-assisted) and recorded");
  await recordPurchaseExecution({
    purchaseRequestId: purchaseRequest.requestId,
    externalReference: `SUPPLIER-ORDER-${Date.now()}`,
    actorId: employeeId,
  });

  const afterPurchase = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
  console.log(`   order — ${afterPurchase.status}`);

  // --- Step 9: quality control --------------------------------------------
  console.log("9. Quality control inspects the product");
  await recordInspection({
    orderId: order.id,
    inspectorId: employeeId,
    checks: [
      { key: "correct_product", passed: true },
      { key: "correct_order", passed: true },
      { key: "code_completeness", passed: true },
      { key: "duplicate_code", passed: true },
      { key: "purchase_evidence", passed: true },
      { key: "activation_instructions", passed: true },
      { key: "delivery_destination", passed: true },
    ],
    notes: "End-to-end test inspection",
  });

  const afterInspection = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
  console.log(`   order — ${afterInspection.status}`);

  // --- Step 10: the activation code is retrieved ---------------------------
  console.log("10. The activation code is retrieved from the purchase result");
  const code = await recordActivationCode({
    orderId: order.id,
    productId: product.id,
    code: `E2E-CODE-${Date.now()}`,
    actorId: employeeId,
    source: "supplier_purchase_result",
  });
  const codeRecord = await prisma.activationCode.findUniqueOrThrow({
    where: { id: code.codeId },
  });
  console.log(`   code ${code.codeId} — status ${codeRecord.status}`);

  // --- Step 11: the administrator authorises the delivery ------------------
  console.log("11. The administrator authorises the delivery");
  await recordDecision({
    orderId: order.id,
    stage: "delivery_authorization",
    decision: "approve",
    actorId: employeeId,
    actorRole: "SUPER_ADMIN",
    reason: "End-to-end test approval",
  });

  // --- Step 12: the delivery is prepared -----------------------------------
  console.log("12. The delivery is prepared");
  const delivery = await prepareDelivery({ orderId: order.id });
  console.log(`   delivery ${delivery.deliveryId} — email dispatch ${delivery.emailDispatchId}`);

  // --- Step 13: the delivery outcome is recorded ---------------------------
  console.log("13. The delivery outcome is recorded");
  await recordDeliveryOutcome({
    deliveryId: delivery.deliveryId,
    status: "delivered",
    actorId: employeeId,
    providerMessageId: `E2E-MSG-${Date.now()}`,
  });

  const final = await prisma.order.findUniqueOrThrow({
    where: { id: order.id },
    include: { deliveries: true, emails: true, codes: true, inspections: true },
  });

  console.log(
    `   order — ${final.status} — deliveries: ${final.deliveries.length} — emails: ${final.emails.length} — codes: ${final.codes.length}`,
  );

  // --- Step 14: the finance report reflects the transaction ----------------
  console.log("\n14. The finance report reflects the transaction");
  const summary = await financialSummary({
    from: new Date(Date.now() - 24 * 60 * 60 * 1000),
    to: new Date(),
  });
  console.log(`   total sales ${summary.totalSales} ${summary.currency}`);
  console.log(`   verified payments ${summary.verifiedPayments} ${summary.currency}`);
  console.log(`   supplier expenses ${summary.supplierExpenses} ${summary.currency}`);
  console.log(`   gross profit ${summary.grossProfit} ${summary.currency}`);

  const profitability = await productProfitability({
    from: new Date(Date.now() - 24 * 60 * 60 * 1000),
    to: new Date(),
  });
  console.log(`   product profitability rows: ${profitability.length}`);

  const csv = toCsv({
    filename: "e2e",
    columns: [{ header: "Metric", value: (row) => String(row.metric) }],
    rows: [
      { metric: "Total sales" },
      { metric: "Net profit" },
    ],
  });
  console.log(`   export produced ${csv.split("\r\n").length} CSV lines`);

  // --- Step 15: the audit trail --------------------------------------------
  console.log("\n15. The audit trail");
  const logs = await prisma.auditLog.findMany({
    where: { orderId: order.id },
    orderBy: { createdAt: "asc" },
  });
  for (const log of logs) {
    console.log(`   ${log.action}`);
  }

  console.log(`\n=== ${logs.length} audited steps. Workflow complete. ===`);

  // --- Cleanup -------------------------------------------------------------
  console.log("\nCleaning up the test records.");
  await prisma.auditLog.deleteMany({ where: { orderId: order.id } });
  await prisma.emailDispatch.deleteMany({ where: { orderId: order.id } });
  await prisma.delivery.deleteMany({ where: { orderId: order.id } });
  await prisma.qualityInspection.deleteMany({ where: { orderId: order.id } });
  await prisma.activationCode.deleteMany({ where: { orderId: order.id } });
  await prisma.purchaseRequest.deleteMany({ where: { orderId: order.id } });
  await prisma.purchase.deleteMany({ where: { orderId: order.id } });
  await prisma.approval.deleteMany({ where: { orderId: order.id } });
  await prisma.payment.deleteMany({ where: { orderId: order.id } });
  await prisma.orderItem.deleteMany({ where: { orderId: order.id } });
  await prisma.order.deleteMany({ where: { id: order.id } });
  await prisma.customer.deleteMany({ where: { email: { contains: "@example.test" } } });
  await prisma.supplierSnapshot.deleteMany({ where: { id: snapshot.id } });
  await prisma.product.deleteMany({ where: { id: product.id } });
  console.log("Cleanup complete.");
}

main()
  .catch((error) => {
    console.error("\nWORKFLOW FAILED:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
