/**
 * The work created when a customer order is received.
 *
 * The task records that an employee should review the order. It does not
 * verify a payment, approve the order, or authorise a purchase or delivery.
 */

import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import type { OrderTx } from "@/lib/services/order-write-lock";
import { isHumanWaitOrderStatus } from "@/lib/office/presence";
import { checkoutCartMarker, ORDER_INTAKE_TASK_KIND, REVIEW_ORDER_ROLE } from "@/lib/workflow/task-routing";

type DutyDb = OrderTx | typeof prisma;

export class OrderIntakeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrderIntakeError";
  }
}

export interface IntakeTaskResult {
  taskId: string;
  created: boolean;
  employeeId: string | null;
}

/**
 * Match the employee's stored status to the tasks that are actually open.
 *
 * `working` is written only for a task that is in progress and is not waiting
 * on a person. An employee with no open task is idle, unless a failed task
 * has already been recorded as `error`.
 */
export async function syncEmployeeDuty(employeeId: string, db: DutyDb = prisma): Promise<void> {
  const open = await db.task.findMany({
    where: {
      employeeId,
      status: { in: ["pending", "assigned", "in_progress", "blocked"] },
    },
    include: { order: { select: { status: true } } },
    orderBy: { createdAt: "asc" },
  });

  const current = open.find((task) => task.status === "in_progress") ?? open[0];

  if (!current) {
    const employee = await db.employee.findUnique({
      where: { id: employeeId },
      select: { agentStatus: true },
    });
    if (employee?.agentStatus === "error") return;
    await db.employee.update({
      where: { id: employeeId },
      data: { agentStatus: "idle", currentTask: null },
    });
    return;
  }

  const waiting = isHumanWaitOrderStatus(current.order?.status);
  const working = current.status === "in_progress" && !waiting;

  await db.employee.update({
    where: { id: employeeId },
    data: {
      agentStatus: working ? "working" : waiting ? "waiting" : "idle",
      currentTask: current.title,
      lastSeenAt: new Date(),
    },
  });
}

async function findIntakeTask(tx: OrderTx, orderId: string) {
  return tx.task.findFirst({
    where: {
      orderId,
      kind: ORDER_INTAKE_TASK_KIND,
      status: { not: "cancelled" },
    },
    orderBy: { createdAt: "asc" },
  });
}

/**
 * Find the order already created for this cart, if a previous attempt committed.
 */
export async function findCheckoutReplay(tx: OrderTx, cartId: string): Promise<string | null> {
  const marker = checkoutCartMarker(cartId);
  const existing = await tx.task.findFirst({
    where: {
      kind: ORDER_INTAKE_TASK_KIND,
      status: { not: "cancelled" },
      description: { contains: marker },
    },
    orderBy: { createdAt: "asc" },
    select: { orderId: true },
  });
  return existing?.orderId ?? null;
}

/**
 * Create the single review task for an order, or return the one already stored.
 *
 * The caller must already be inside the order's write transaction. The order
 * row is locked so two attempts cannot insert two tasks. Assignment happens
 * only when exactly one employee has the review role. Zero or several leave
 * the task unassigned.
 */
export async function ensureOrderIntakeTask(
  tx: OrderTx,
  input: { orderId: string; reference: string; cartId?: string | null },
): Promise<IntakeTaskResult> {
  const locked = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Order" WHERE "id" = ${input.orderId} FOR UPDATE
  `;
  if (locked.length !== 1) {
    throw new OrderIntakeError("That order does not exist.");
  }

  const existing = await findIntakeTask(tx, input.orderId);
  if (existing) {
    return { taskId: existing.id, created: false, employeeId: existing.employeeId };
  }

  const candidates = await tx.employee.findMany({
    where: { role: REVIEW_ORDER_ROLE },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  const employeeId = candidates.length === 1 ? candidates[0]!.id : null;
  const marker = input.cartId ? checkoutCartMarker(input.cartId) : null;

  const task = await tx.task.create({
    data: {
      title: `Review order ${input.reference}`,
      description: marker
        ? `Receive the order and hold it for human payment review. This task does not approve the order or verify payment.\n${marker}`
        : "Receive the order and hold it for human payment review. This task does not approve the order or verify payment.",
      status: employeeId ? "assigned" : "pending",
      priority: "normal",
      kind: ORDER_INTAKE_TASK_KIND,
      employeeId,
      orderId: input.orderId,
      startedAt: null,
      completedAt: null,
    },
  });

  if (employeeId) {
    await syncEmployeeDuty(employeeId, tx);
  }

  await writeAuditLog(
    {
      entityType: "Task",
      entityId: task.id,
      orderId: input.orderId,
      action: "task.enqueued",
      actorId: null,
      detail: {
        kind: ORDER_INTAKE_TASK_KIND,
        employeeId,
        assigned: employeeId !== null,
        candidateCount: candidates.length,
      },
    },
    tx,
  );

  return { taskId: task.id, created: true, employeeId };
}

/** Hold the cart row so two checkouts of the same cart cannot both create an order. */
export async function lockCheckoutCart(tx: OrderTx, cartId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`checkout:${cartId}`}))`;
  const locked = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Cart" WHERE "id" = ${cartId} FOR UPDATE
  `;
  if (locked.length !== 1) {
    throw new OrderIntakeError("The cart no longer exists.");
  }
}
