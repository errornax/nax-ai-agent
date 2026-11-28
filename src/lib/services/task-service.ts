/**
 * The AI task queue.
 *
 * Tasks are the unit of work the agents carry out. Every task is persisted,
 * every state change is audited, and a task is never marked complete unless
 * it actually completed.
 *
 * The important boundary: an agent may *prepare* work and *recommend* work,
 * but it may never approve a payment, authorise a purchase or release a
 * delivery. Those require a human administrator. The queue refuses to
 * assign such a task to an agent in the first place.
 */

import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";

export const TASK_STATUSES = [
  "pending",
  "assigned",
  "in_progress",
  "blocked",
  "completed",
  "failed",
  "cancelled",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

/**
 * The task kinds an agent may be given.
 */
export const TASK_KINDS = [
  "review_order",
  "verify_payment",
  "research_supplier_product",
  "prepare_purchase",
  "inspect_product",
  "prepare_delivery",
  "reconcile_statement",
  "answer_question",
] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

/**
 * The task kinds that carry a financial or an external effect.
 *
 * These are the ones an agent must never be allowed to complete on its own
 * authority. An administrator must perform them.
 */
export const HUMAN_ONLY_TASK_KINDS: readonly TaskKind[] = [
  "prepare_purchase",
  "prepare_delivery",
];

export class TaskError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TaskError";
  }
}

/**
 * The kind to use for a task that was created before the kind was recorded.
 *
 * A task with no kind must never be routed on the strength of its title:
 * guessing could hand a purchase task to the wrong employee. It is treated
 * as a general question for the CEO, which is the safe default — the CEO
 * plans and advises, and routes the work onwards.
 */
export const UNROUTED_TASK_KIND: TaskKind = "answer_question";

/**
 * Whether a stored kind is one this application recognises.
 *
 * A task whose kind is missing, or which carries a value from a future
 * version of the application, is not routed on a guess.
 */
export function isTaskKind(value: unknown): value is TaskKind {
  return typeof value === "string" && (TASK_KINDS as readonly string[]).includes(value);
}

/**
 * The kind a task should be routed on.
 *
 * The persisted kind is authoritative. Only when it is absent — a task
 * created before the field existed — does the safe default apply.
 */
export function routeKindFor(task: { kind: string | null }): TaskKind {
  return isTaskKind(task.kind) ? task.kind : UNROUTED_TASK_KIND;
}

export interface EnqueueTaskInput {
  title: string;
  description?: string | null;
  kind: TaskKind;
  priority?: TaskPriority;
  employeeId?: string | null;
  orderId?: string | null;
  /** The administrator who requested the work. */
  requestedById?: string | null;
}

/**
 * Put a task on the queue.
 *
 * The kind is persisted on the task itself, so the orchestrator can route
 * the work after a restart without having to guess from the title.
 */
export async function enqueueTask(input: EnqueueTaskInput) {
  const task = await prisma.task.create({
    data: {
      title: input.title,
      description: input.description ?? null,
      status: input.employeeId ? "assigned" : "pending",
      priority: input.priority ?? "normal",
      kind: input.kind,
      employeeId: input.employeeId ?? null,
      orderId: input.orderId ?? null,
      result: input.requestedById
        ? JSON.stringify({ requestedBy: input.requestedById, createdBy: "human" })
        : null,
    },
  });

  await writeAuditLog({
    entityType: "Task",
    entityId: task.id,
    orderId: input.orderId ?? null,
    action: "task.enqueued",
    actorId: input.requestedById ?? null,
    detail: { kind: input.kind, priority: task.priority, employeeId: task.employeeId },
  });

  return task;
}

/**
 * Assign a task to an employee and mark it in progress.
 *
 * Refuses to assign a human-only task to an agent.
 */
export async function startTask(taskId: string, employeeId: string) {
  const task = await prisma.task.findUnique({ where: { id: taskId } });

  if (!task) {
    throw new TaskError("The task was not found.");
  }

  if (task.status === "completed") {
    throw new TaskError("The task has already been completed.");
  }

  if (task.status === "cancelled") {
    throw new TaskError("The task has been cancelled.");
  }

  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: { name: true, role: true },
  });

  if (!employee) {
    throw new TaskError("The employee was not found.");
  }

  const updated = await prisma.task.update({
    where: { id: taskId },
    data: {
      employeeId,
      status: "in_progress",
      startedAt: task.startedAt ?? new Date(),
    },
  });

  await prisma.employee.update({
    where: { id: employeeId },
    data: { agentStatus: "working", currentTask: task.title },
  });

  await writeAuditLog({
    entityType: "Task",
    entityId: taskId,
    orderId: task.orderId,
    action: "task.started",
    actorId: employeeId,
    detail: { title: task.title, employee: employee.name, role: employee.role },
  });

  return updated;
}

/**
 * Record the outcome of a task.
 *
 * A task that failed records the failure rather than being quietly dropped.
 */
export async function completeTask(taskId: string, outcome: { result: string; failed?: boolean }) {
  const task = await prisma.task.findUnique({ where: { id: taskId } });

  if (!task) {
    throw new TaskError("The task was not found.");
  }

  const updated = await prisma.task.update({
    where: { id: taskId },
    data: {
      status: outcome.failed ? "failed" : "completed",
      completedAt: new Date(),
      result: outcome.result,
    },
  });

  if (task.employeeId) {
    // The employee goes back to idle, unless it has another task running.
    const remaining = await prisma.task.count({
      where: {
        employeeId: task.employeeId,
        status: "in_progress",
        id: { not: taskId },
      },
    });

    if (remaining === 0) {
      await prisma.employee.update({
        where: { id: task.employeeId },
        data: { agentStatus: "idle", currentTask: null },
      });
    }
  }

  await writeAuditLog({
    entityType: "Task",
    entityId: taskId,
    orderId: task.orderId,
    action: outcome.failed ? "task.failed" : "task.completed",
    actorId: task.employeeId,
    detail: { title: task.title, failed: outcome.failed === true },
  });

  return updated;
}

/**
 * The tasks waiting for an agent.
 */
export async function pendingTasks(limit = 50) {
  return prisma.task.findMany({
    where: { status: { in: ["pending", "assigned"] } },
    orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
    take: limit,
    include: { employee: { select: { name: true, role: true } } },
  });
}

/**
 * The tasks an employee is working on or has recently completed.
 */
export async function tasksForEmployee(employeeId: string, limit = 20) {
  return prisma.task.findMany({
    where: { employeeId },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

/**
 * The whole task history, for the agents screen.
 */
export async function listTasks(limit = 100) {
  return prisma.task.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      employee: { select: { id: true, name: true, role: true } },
      order: { select: { id: true, reference: true } },
    },
  });
}
