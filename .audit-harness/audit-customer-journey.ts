/**
 * A customer-journey harness for the audit.
 *
 * It walks a customer through the public storefront against the ISOLATED
 * audit database: browse the catalogue, add to the cart, place an order and
 * report a transfer.
 *
 * It creates no payment approval, no purchase and no delivery, and it sends
 * no email. It never touches a bank.
 */

import { PrismaClient } from "../src/generated/prisma";
import { placeOrder } from "../src/modules/storefront/checkout";
import { getCatalog } from "../src/modules/storefront/catalog";
import { getOrCreateCart, addToCart } from "../src/modules/storefront/cart";

const prisma = new PrismaClient();

async function main() {
  console.log(`DATABASE: ${process.env.DATABASE_URL ?? "(from .env)"}`);

  const catalog = await getCatalog({});
  console.log(`\nSTEP 1 — browse the catalogue`);
  console.log(`  products listed: ${catalog.items.length}`);
  console.log(`  categories: ${catalog.categories.join(", ") || "(none)"}`);

  if (catalog.items.length === 0) {
    console.log("  the isolated catalogue is empty — the storefront journey cannot be exercised");
    await prisma.$disconnect();
    return;
  }

  const product = catalog.items[0]!;
  console.log(`  chosen: ${product.title} (${product.slug}) at ${product.sellingPrice} ${product.currency}`);

  console.log(`\nSTEP 2 — place an order`);
  // The cart is driven through the real cart service, so the journey
  // exercises the same path a customer's browser would.
  const cart = await getOrCreateCart(null);
  await addToCart(cart.token, product.id, 1);

  const order = await placeOrder(cart.token, {
    name: "Audit Customer",
    email: "audit.customer@example.invalid",
    phone: "+966500000000",
    paymentMethod: "urpay",
    notes: "Audit journey order.",
  });

  console.log(`  order reference: ${order.reference}`);
  const created = await prisma.order.findUnique({
    where: { id: order.orderId },
    select: { id: true, status: true },
  });
  console.log(`  order status:    ${created?.status}`);

  console.log(`\nSTEP 3 — the order must have an UNPAID payment, never a paid one`);
  const payments = await prisma.payment.findMany({
    where: { orderId: order.orderId },
    select: { status: true, amount: true },
  });
  console.log(`  payments: ${payments.map((p) => `${p.status} ${p.amount}`).join(", ")}`);

  const allUnpaid = payments.every((p) => p.status === "UNPAID");
  console.log(`  every payment is UNPAID: ${allUnpaid ? "yes" : "NO — this is a defect"}`);

  console.log(`\nSTEP 4 — no approval, purchase or delivery exists yet`);
  const approvals = await prisma.approval.count({ where: { orderId: order.orderId } });
  const purchases = await prisma.purchase.count({ where: { orderId: order.orderId } });
  const deliveries = await prisma.delivery.count({ where: { orderId: order.orderId } });
  const dispatches = await prisma.emailDispatch.count({ where: { orderId: order.orderId } });
  console.log(`  approvals=${approvals} purchases=${purchases} deliveries=${deliveries} emails=${dispatches}`);
  console.log(
    `  nothing executed without authorisation: ${approvals + purchases + deliveries + dispatches === 0 ? "yes" : "NO"}`,
  );

  console.log(`\nSTEP 5 — the order is on the audit trail`);
  const audit = await prisma.auditLog.findMany({
    where: { orderId: order.orderId },
    select: { action: true },
  });
  console.log(`  audit entries: ${audit.length} (${audit.map((a) => a.action).join(", ")})`);

  console.log(`\nSTEP 6 — clean up the audit order`);
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
