import { prisma } from "@/lib/prisma";
import { requireSession } from "@/modules/auth/guards";
import { OverviewClient } from "@/components/overview/OverviewClient";
import type { ActivityRow, EmployeeRow, OrderRow, StatCardData } from "@/components/overview/types";
import type { BadgeTone } from "@/components/ui/StatusBadge";

export const dynamic = "force-dynamic";

/** Map an order status to a badge tone. */
function orderTone(status: string): BadgeTone {
  if (status === "cancelled") return "error";
  if (status === "delivered" || status === "accounted") return "success";
  if (status.includes("approved") || status.includes("authorized")) return "accent";
  if (status === "quality_passed" || status === "code_retrieved") return "info";
  return "neutral";
}

function agentTone(status: string): BadgeTone {
  if (status === "working") return "success";
  if (status === "waiting") return "warning";
  if (status === "error") return "error";
  if (status === "idle") return "accent";
  return "neutral";
}

export default async function OverviewPage() {
  // Every page in this group requires a valid administrator session.
  await requireSession();

  const [employeeCount, orderCount, pendingApprovals, orders, employees, activity] =
    await Promise.all([
      prisma.employee.count(),
      prisma.order.count({
        where: { status: { notIn: ["delivered", "accounted", "cancelled"] } },
      }),
      prisma.approval.count({ where: { status: "pending" } }),
      prisma.order.findMany({
        include: { customer: true },
        orderBy: { createdAt: "desc" },
        take: 8,
      }),
      prisma.employee.findMany({ orderBy: { role: "asc" } }),
      prisma.auditLog.findMany({
        include: { actor: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
    ]);

  const openOrderValue = orders
    .filter((order) => !["delivered", "accounted", "cancelled"].includes(order.status))
    .reduce((sum, order) => sum + order.totalAmount, 0);

  const stats: StatCardData[] = [
    { label: "Employees", value: String(employeeCount) },
    { label: "Open orders", value: String(orderCount) },
    { label: "Pending approvals", value: String(pendingApprovals) },
    {
      label: "Open order value",
      value: `${openOrderValue.toFixed(2)} SAR`,
      hint: "Across the currently listed orders",
    },
  ];

  const orderRows: OrderRow[] = orders.map((order) => ({
    id: order.id,
    reference: order.reference,
    customerName: order.customer.name,
    customerEmail: order.customer.email,
    status: order.status,
    statusTone: orderTone(order.status),
    totalAmount: order.totalAmount,
    currency: order.currency,
    createdAt: new Date(order.createdAt).toLocaleDateString(),
  }));

  const employeeRows: EmployeeRow[] = employees.map((employee) => ({
    id: employee.id,
    name: employee.name,
    title: employee.title,
    statusLabel: employee.agentStatus,
    statusTone: agentTone(employee.agentStatus),
  }));

  const activityRows: ActivityRow[] = activity.map((entry) => ({
    id: entry.id,
    action: entry.action,
    actorName: entry.actor?.name ?? null,
    createdAt: new Date(entry.createdAt).toLocaleString(),
  }));

  return (
    <OverviewClient
      stats={stats}
      employees={employeeRows}
      orders={orderRows}
      activity={activityRows}
    />
  );
}
