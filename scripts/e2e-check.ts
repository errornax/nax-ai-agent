import { PrismaClient } from "../src/generated/prisma";
const prisma = new PrismaClient();
async function main() {
  const orders = await prisma.order.findMany({ include: { customer: true, items: true, payments: true, approvals: true, purchase: true, codes: true, inspections: true, deliveries: true, emails: true }, orderBy: { createdAt: "desc" }, take: 3 });
  for (const o of orders) {
    console.log(o.reference, o.status, o.totalAmount, "payments:", o.payments.map(p=>p.status).join(","), "appr:", o.approvals.map(a=>`${a.stage}:${a.status}`).join(","), "purch:", o.purchase?.status ?? "-", "codes:", o.codes.length, "insp:", o.inspections.length, "deliv:", o.deliveries.length, "email:", o.emails.length);
  }
  console.log("total orders:", await prisma.order.count());
}
main().finally(()=>prisma.$disconnect());
