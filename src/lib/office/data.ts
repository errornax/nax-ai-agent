/**
 * The office's read-only data layer.
 *
 * Everything here is a plain query against the database. Nothing in this
 * file writes, and nothing calls a service that can write. The office is a
 * viewer over the company's real state, so it must never be able to change
 * it.
 *
 * Every figure the office shows is counted from the database. Where a
 * figure cannot be computed, the field is null and the screen says so,
 * rather than inventing a number.
 */

import { moneyString } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { DEPARTMENTS, DEPARTMENT_BY_ID, seatFor, standFor } from "@/lib/office/floor-plan";
import { activityForPresence } from "@/lib/office/travel";
import { safeOfficeFailureDetail } from "@/lib/office/error-detail";
import {
  isOpenTaskStatus,
  settledPresence,
  shouldStandAtWorkstation,
} from "@/lib/office/presence";
import type { OfficeActivityItem, OfficeSnapshot } from "@/lib/office/snapshot";
import {
  ORDER_STATUSES,
  type OrderStatus,
} from "@/lib/workflow/order-state-machine";
import {
  ROLE_COLORS,
  STATUS_COLORS,
  type AgentStatus,
  type OfficeEmployee,
  type OfficeMetrics,
  type OfficeTask,
} from "@/lib/types";

/**
 * Orders that have been handed to the customer or closed after delivery.
 *
 * These are the persisted order-state-machine values. A lowercase legacy
 * string such as "delivered" is not a status and must not be counted here.
 */
export const COMPLETED_ORDER_STATUSES = ["DELIVERED", "COMPLETED"] as const satisfies readonly OrderStatus[];

/**
 * A cancelled order is neither completed nor still in progress.
 */
export const CANCELLED_ORDER_STATUS = "CANCELLED" as const satisfies OrderStatus;

const PENDING_EXCLUDED_ORDER_STATUSES = [
  ...COMPLETED_ORDER_STATUSES,
  CANCELLED_ORDER_STATUS,
] as const satisfies readonly OrderStatus[];

/** The task statuses that count as pending or in progress. */
const ACTIVE_TASK_STATUSES = ["pending", "in_progress", "assigned", "running"];

/**
 * The employee rows for the office.
 *
 * The employee stands at the room's standing point until a stored task sends
 * them to the workstation. The stored workstation row is kept for its label.
 */
export async function loadOfficeEmployees(): Promise<OfficeEmployee[]> {
  const employees = await prisma.employee.findMany({
    include: {
      workstations: { take: 1 },
      tasks: {
        where: {
          status: { in: ["pending", "assigned", "in_progress", "blocked", "completed", "failed"] },
        },
        orderBy: { updatedAt: "desc" },
        take: 20,
        include: { order: { select: { reference: true, status: true } } },
      },
    },
    orderBy: { role: "asc" },
  });

  return employees.map((employee) => {
    const department = DEPARTMENTS.find((item) => item.role === employee.role) ?? null;
    const workstation = employee.workstations[0];
    const seat = department ? seatFor(department) : null;
    const stand = department ? standFor(department) : null;
    const status = (employee.agentStatus ?? "offline") as AgentStatus;

    const tasks = employee.tasks;
    const openTasks = tasks.filter((task) => isOpenTaskStatus(task.status));
    const doneTasks = tasks.filter((task) => task.status === "completed");
    const latestCompletion = doneTasks.find((task) => task.completedAt)?.completedAt ?? null;
    const latestFailure = tasks.find((task) => task.status === "failed") ?? null;
    const primary =
      openTasks.find((task) => task.status === "in_progress") ?? openTasks[0] ?? null;
    const presence = settledPresence({
      agentStatus: status,
      openTasks: openTasks.map((task) => ({
        status: task.status,
        orderStatus: task.order?.status ?? null,
      })),
      lastCompletedAt: latestCompletion,
    });
    const atWork = shouldStandAtWorkstation(presence, openTasks.length > 0);
    const homeX = stand?.x ?? seat?.x ?? workstation?.x ?? department?.x ?? 0;
    const homeZ = stand?.z ?? seat?.z ?? workstation?.z ?? department?.z ?? 0;
    const workX = seat?.x ?? workstation?.x ?? homeX;
    const workZ = seat?.z ?? workstation?.z ?? homeZ;

    return {
      id: employee.id,
      name: employee.name,
      role: employee.role,
      title: employee.title,
      agentStatus: status,
      currentTask: employee.currentTask,
      accentColor: ROLE_COLORS[employee.role] ?? "#5b7f5f",
      statusColor: STATUS_COLORS[presence] ?? STATUS_COLORS.offline,
      avatar: {
        skin: undefined,
        suit: undefined,
        hair: undefined,
        height: undefined,
      },
      rawAvatar: employee.avatar,
      x: atWork ? workX : homeX,
      z: atWork ? workZ : homeZ,
      rotationY: seat?.rotationY ?? workstation?.rotationY ?? 0,
      workstationLabel: workstation?.label ?? department?.label ?? "Unassigned",
      activity: activityForPresence(presence),
      departmentId: department?.id ?? "",
      departmentLabel: department?.label ?? "—",
      departmentLabelAr: department?.labelAr ?? "—",
      taskCount: tasks.length,
      completedTaskCount: doneTasks.length,
      taskTitles: openTasks.slice(0, 5).map((task) => task.title),
      recentTaskTitles: doneTasks.slice(0, 4).map((task) => task.title),
      meetingTitle: null,
      presence,
      atWork,
      lastCompletedAt: latestCompletion?.toISOString() ?? null,
      failureDetail: presence === "error" ? safeOfficeFailureDetail(latestFailure?.result) : null,
      homeX,
      homeZ,
      workX,
      workZ,
      taskKind: primary?.kind ?? null,
      taskStatus: primary?.status ?? doneTasks[0]?.status ?? latestFailure?.status ?? null,
      orderReference: primary?.order?.reference ?? null,
    };
  });
}

/**
 * The live company metrics for the office screens.
 *
 * Every number is a real count from the database.
 */
export async function loadOfficeMetrics(): Promise<OfficeMetrics> {
  const [
    totalOrders,
    totalCustomers,
    completedOrders,
    pendingOrders,
    totalEmployees,
    pendingTasks,
    activeTasks,
    completedTasks,
    pendingApprovals,
    approvedApprovals,
    rejectedApprovals,
    rejectedInspections,
    pendingInspections,
    verifiedPayments,
    outstandingPayments,
    completedDeliveries,
    unreadAlerts,
  ] = await Promise.all([
    prisma.order.count(),
    prisma.customer.count(),
    prisma.order.count({ where: { status: { in: [...COMPLETED_ORDER_STATUSES] } } }),
    prisma.order.count({
      where: { status: { notIn: [...PENDING_EXCLUDED_ORDER_STATUSES] } },
    }),
    prisma.employee.count(),
    prisma.task.count({ where: { status: "pending" } }),
    prisma.task.count({ where: { status: { in: ACTIVE_TASK_STATUSES } } }),
    prisma.task.count({ where: { status: "completed" } }),
    prisma.approval.count({ where: { status: "pending" } }),
    prisma.approval.count({ where: { status: "approved" } }),
    prisma.approval.count({ where: { status: "rejected" } }),
    prisma.qualityInspection.count({ where: { status: "rejected" } }),
    prisma.qualityInspection.count({ where: { status: "pending" } }),
    prisma.payment.aggregate({
      where: { status: "ADMIN_APPROVED" },
      _sum: { amount: true },
    }),
    prisma.payment.aggregate({
      where: { status: { notIn: ["ADMIN_APPROVED", "REJECTED", "PAYMENT_MISMATCH"] } },
      _sum: { amount: true },
    }),
    prisma.delivery.count({ where: { status: "delivered" } }),
    prisma.notification.count({ where: { read: false } }),
  ]);

  return {
    totalOrders,
    totalCustomers,
    completedOrders,
    pendingOrders,
    totalEmployees,
    pendingTasks,
    activeTasks,
    completedTasks,
    pendingApprovals,
    approvedApprovals,
    rejectedApprovals,
    openRiskAlerts: rejectedInspections,
    pendingQualityReviews: pendingInspections,
    verifiedRevenue: moneyString(verifiedPayments._sum.amount ?? 0),
    outstandingRevenue: moneyString(outstandingPayments._sum.amount ?? 0),
    currency: "SAR",
    completedDeliveries,
    unreadAlerts,
  };
}

/**
 * The most recent tasks, for the task-management screen.
 */
export async function loadOfficeTasks(limit = 12): Promise<OfficeTask[]> {
  const tasks = await prisma.task.findMany({
    include: { employee: { select: { id: true, name: true } } },
    orderBy: { updatedAt: "desc" },
    take: limit,
  });

  return tasks.map((task) => ({
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    kind: task.kind,
    assigneeId: task.employeeId,
    assigneeName: task.employee?.name ?? null,
    createdAt: task.createdAt.toISOString(),
    startedAt: task.startedAt?.toISOString() ?? null,
    completedAt: task.completedAt?.toISOString() ?? null,
  }));
}

/**
 * Recent company activity for the office, without the audit payload.
 *
 * The payload can contain customer addresses, payment references and other
 * operational detail. The office only needs who did what, and when.
 */
export async function loadOfficeActivity(limit = 8): Promise<OfficeActivityItem[]> {
  const entries = await prisma.auditLog.findMany({
    include: { actor: { select: { name: true, role: true } } },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return entries.map((entry) => ({
    id: entry.id,
    action: entry.action,
    actorName: entry.actor?.name ?? null,
    actorRole: entry.actor?.role ?? null,
    createdAt: entry.createdAt.toISOString(),
  }));
}

/**
 * One read-only view of the office.
 *
 * The same loaders feed the page and the snapshot endpoint, so a refresh
 * cannot disagree with the first paint.
 */
export async function loadOfficeSnapshot(): Promise<OfficeSnapshot> {
  const [employees, metrics, tasks, activity] = await Promise.all([
    loadOfficeEmployees(),
    loadOfficeMetrics(),
    loadOfficeTasks(10),
    loadOfficeActivity(8),
  ]);

  return {
    generatedAt: new Date().toISOString(),
    employees,
    metrics,
    tasks,
    activity,
  };
}

/**
 * Whether a stored status is one the order state machine actually persists.
 */
export function isPersistedOrderStatus(status: string): status is OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(status);
}

/**
 * The departments that actually have an employee in them, so the navigation
 * can show a headcount.
 */
export function departmentHeadcount(employees: OfficeEmployee[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const department of DEPARTMENTS) {
    counts[department.id] = employees.filter(
      (employee) => employee.role === department.role,
    ).length;
  }
  return counts;
}

export { DEPARTMENT_BY_ID };
