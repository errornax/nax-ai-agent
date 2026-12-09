import { moneyString, sumMoney } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { formatDate, formatDateTime, formatMoney } from "@/lib/i18n/format";
import { getCopy } from "@/lib/i18n/copy";
import { employeeDisplayName } from "@/lib/employees/display-name";
import { agentStatusLabel, orderStatusLabel } from "@/lib/i18n/labels";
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
  const { locale, t } = await getCopy();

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
        include: { actor: { select: { name: true, role: true } } },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
    ]);

  const openOrderValue = sumMoney(
    orders
      .filter((order) => !["delivered", "accounted", "cancelled"].includes(order.status))
      .map((order) => order.totalAmount),
  );

  const stats: StatCardData[] = [
    { label: t("overview.employees"), value: String(employeeCount) },
    { label: t("overview.orders"), value: String(orderCount) },
    { label: t("overview.pendingApprovals"), value: String(pendingApprovals) },
    {
      label: t("overview.openValue"),
      value: formatMoney(locale, openOrderValue, "SAR"),
      hint: t("overview.openValueHint"),
    },
  ];

  const orderRows: OrderRow[] = orders.map((order) => ({
    id: order.id,
    reference: order.reference,
    customerName: order.customer.name,
    customerEmail: order.customer.email,
    status: orderStatusLabel(locale, order.status),
    statusTone: orderTone(order.status),
    totalAmount: moneyString(order.totalAmount),
    currency: order.currency,
    createdAt: formatDate(locale, order.createdAt),
  }));

  const employeeRows: EmployeeRow[] = employees.map((employee) => ({
    id: employee.id,
    name: employeeDisplayName(employee.role, locale, employee.name),
    title: employee.title,
    statusLabel: agentStatusLabel(locale, employee.agentStatus),
    statusTone: agentTone(employee.agentStatus),
  }));

  const activityRows: ActivityRow[] = activity.map((entry) => ({
    id: entry.id,
    action: entry.action,
    actorName: entry.actor
      ? employeeDisplayName(entry.actor.role, locale, entry.actor.name)
      : null,
    createdAt: formatDateTime(locale, entry.createdAt),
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
