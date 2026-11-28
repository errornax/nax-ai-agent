/**
 * A read-only inventory of the database.
 *
 * It only ever runs `count` and `findMany` — no writes — so it can be
 * pointed at either the development database or the isolated audit database
 * without changing anything.
 *
 * Usage: AUDIT_DB="file:./audit-test.db" npx tsx scripts/audit-db-inventory.ts
 */

import { PrismaClient } from "../src/generated/prisma";

const prisma = new PrismaClient();

async function main() {
  const target = process.env.AUDIT_DB ?? "(from .env)";

  console.log(`DATABASE: ${target}`);

  const counts: Array<[string, number]> = [
    ["Role", await prisma.role.count()],
    ["User", await prisma.user.count()],
    ["Employee", await prisma.employee.count()],
    ["Workstation", await prisma.workstation.count()],
    ["Session", await prisma.session.count()],
    ["Supplier", await prisma.supplier.count()],
    ["Product", await prisma.product.count()],
    ["StorefrontProduct", await prisma.storefrontProduct.count()],
    ["StorefrontOrderItem", await prisma.storefrontOrderItem.count()],
    ["Cart", await prisma.cart.count()],
    ["CartItem", await prisma.cartItem.count()],
    ["OrderTracking", await prisma.orderTracking.count()],
    ["ProductVerification", await prisma.productVerification.count()],
    ["LedgerEntry", await prisma.ledgerEntry.count()],
    ["ImportBatch", await prisma.importBatch.count()],
    ["Fee", await prisma.fee.count()],
    ["Notification", await prisma.notification.count()],
    ["LoginAttempt", await prisma.loginAttempt.count()],
    ["Customer", await prisma.customer.count()],
    ["Order", await prisma.order.count()],
    ["OrderItem", await prisma.orderItem.count()],
    ["Payment", await prisma.payment.count()],
    ["PaymentReceipt", await prisma.paymentReceipt.count()],
    ["BankTransaction", await prisma.bankTransaction.count()],
    ["Approval", await prisma.approval.count()],
    ["Purchase", await prisma.purchase.count()],
    ["PurchaseRequest", await prisma.purchaseRequest.count()],
    ["SupplierSnapshot", await prisma.supplierSnapshot.count()],
    ["PriceChange", await prisma.priceChange.count()],
    ["QualityInspection", await prisma.qualityInspection.count()],
    ["ActivationCode", await prisma.activationCode.count()],
    ["Delivery", await prisma.delivery.count()],
    ["EmailDispatch", await prisma.emailDispatch.count()],
    ["AuditLog", await prisma.auditLog.count()],
    ["Task", await prisma.task.count()],
    ["AgentMessage", await prisma.agentMessage.count()],
    ["SystemSetting", await prisma.systemSetting.count()],
  ];

  console.log("\n=== ROW COUNTS ===");
  for (const [name, count] of counts) {
    console.log(`${String(count).padStart(6)}  ${name}`);
  }

  console.log("\n=== EMPLOYEES / AGENT CLASSIFICATION ===");
  const employees = await prisma.employee.findMany({
    select: { id: true, name: true, role: true, title: true, agentStatus: true, currentTask: true, lastSeenAt: true },
    orderBy: { role: "asc" },
  });
  for (const employee of employees) {
    console.log(
      `  ${employee.role.padEnd(22)} ${employee.name.padEnd(22)} status=${(employee.agentStatus ?? "?").padEnd(9)} lastSeen=${employee.lastSeenAt?.toISOString() ?? "never"} task=${employee.currentTask ?? "-"}`,
    );
  }

  console.log("\n=== USER <-> EMPLOYEE LINKAGE (rule 15 attribution) ===");
  // The addresses themselves are personal data and are not printed; only the
  // structural facts the audit needs are reported.
  const users = await prisma.user.findMany({
    select: { id: true, active: true, employeeId: true, role: { select: { name: true } } },
  });
  const linked = users.filter((user) => user.employeeId !== null).length;
  const inactive = users.filter((user) => !user.active).length;
  console.log(`  total users: ${users.length}`);
  console.log(`  linked to an employee: ${linked}`);
  console.log(`  unlinked to an employee: ${users.length - linked}`);
  console.log(`  inactive accounts: ${inactive}`);
  for (const user of users) {
    console.log(
      `    role=${(user.role.name ?? "?").padEnd(14)} employeeId=${user.employeeId ?? "NONE"} active=${user.active}`,
    );
  }

  console.log("\n=== ORDER STATUS DISTRIBUTION ===");
  const orders = await prisma.order.findMany({ select: { status: true, totalAmount: true, currency: true } });
  const byStatus = new Map<string, { count: number; total: number }>();
  for (const order of orders) {
    const entry = byStatus.get(order.status) ?? { count: 0, total: 0 };
    entry.count += 1;
    entry.total += order.totalAmount;
    byStatus.set(order.status, entry);
  }
  for (const [status, entry] of [...byStatus.entries()].sort()) {
    console.log(`  ${status.padEnd(28)} count=${String(entry.count).padStart(3)}  total=${entry.total.toFixed(2)}`);
  }

  console.log("\n=== PAYMENT STATUS DISTRIBUTION ===");
  const payments = await prisma.payment.findMany({ select: { status: true, amount: true } });
  const payByStatus = new Map<string, { count: number; total: number }>();
  for (const payment of payments) {
    const entry = payByStatus.get(payment.status) ?? { count: 0, total: 0 };
    entry.count += 1;
    entry.total += payment.amount;
    payByStatus.set(payment.status, entry);
  }
  for (const [status, entry] of [...payByStatus.entries()].sort()) {
    console.log(`  ${status.padEnd(28)} count=${String(entry.count).padStart(3)}  total=${entry.total.toFixed(2)}`);
  }

  console.log("\n=== AUDIT LOG SAMPLE (last 5 actions, no secrets) ===");
  const logs = await prisma.auditLog.findMany({
    select: { action: true, entityType: true, actorId: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  for (const log of logs) {
    console.log(`  ${log.createdAt.toISOString()}  ${log.action.padEnd(28)} ${log.entityType} actor=${log.actorId ?? "system"}`);
  }

  console.log(`\n=== SYSTEM SETTINGS (keys and whether a value is set — no values) ===`);
  const settings = await prisma.systemSetting.findMany({ select: { key: true, value: true } });
  for (const setting of settings) {
    const set = Boolean(setting.value && setting.value.trim().length > 0);
    console.log(`  ${setting.key.padEnd(34)} ${set ? "SET" : "empty"}`);
  }

  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
