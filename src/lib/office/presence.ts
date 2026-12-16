/**
 * Office presence derived from stored tasks.
 *
 * The database keeps the existing agent statuses (`idle`, `working`,
 * `waiting`, `offline`, `error`). Assigned, moving, and completed are
 * presented from the task and the character's travel. A person is never
 * shown as working unless an open task is actually in progress.
 */

export const OFFICE_PRESENCES = [
  "idle",
  "assigned",
  "moving",
  "working",
  "waiting",
  "completed",
  "error",
] as const;

export type OfficePresence = (typeof OFFICE_PRESENCES)[number];

/** Task statuses that still belong to an employee. */
export const OPEN_TASK_STATUSES = ["pending", "assigned", "in_progress", "blocked"] as const;

/**
 * Order statuses where the next action belongs to a person outside the
 * current task. The employee waits; the task does not count as approval.
 */
export const HUMAN_WAIT_ORDER_STATUSES = [
  "AWAITING_CUSTOMER_PAYMENT",
  "AWAITING_ADMIN_APPROVAL",
  "AWAITING_PURCHASE_APPROVAL",
  "QUALITY_APPROVED",
] as const;

export function isHumanWaitOrderStatus(status: string | null | undefined): boolean {
  return (
    typeof status === "string" &&
    (HUMAN_WAIT_ORDER_STATUSES as readonly string[]).includes(status)
  );
}

export function isOpenTaskStatus(status: string): boolean {
  return (OPEN_TASK_STATUSES as readonly string[]).includes(status);
}

export interface PresenceTask {
  status: string;
  orderStatus: string | null;
}

/**
 * The state an employee should show once they are standing still.
 *
 * `moving` is not decided here. The travel step adds it while the character
 * is between the standing point and the workstation.
 */
export function settledPresence(input: {
  agentStatus: string;
  openTasks: PresenceTask[];
  lastCompletedAt?: string | Date | null;
  now?: number;
}): OfficePresence {
  const open = input.openTasks.filter((task) => isOpenTaskStatus(task.status));

  if (open.length === 0) {
    if (input.agentStatus === "error") return "error";
    return isRecentCompletion(input.lastCompletedAt, input.now) ? "completed" : "idle";
  }

  if (input.agentStatus === "error") return "error";

  const primary = open.find((task) => task.status === "in_progress") ?? open[0]!;

  if (isHumanWaitOrderStatus(primary.orderStatus)) return "waiting";
  if (primary.status === "in_progress") return "working";
  if (primary.status === "blocked") return "waiting";
  return "assigned";
}

/** A brief presentation derived from the task's real completion timestamp. */
export function isRecentCompletion(
  completedAt: string | Date | null | undefined,
  now = Date.now(),
  durationMs = 5_000,
): boolean {
  if (!completedAt) return false;
  const timestamp = completedAt instanceof Date ? completedAt.getTime() : Date.parse(completedAt);
  const age = now - timestamp;
  return Number.isFinite(timestamp) && age >= 0 && age <= durationMs;
}

/**
 * Whether the stored work places the employee at the workstation.
 * An error or a working label with no open task does not.
 */
export function shouldStandAtWorkstation(presence: OfficePresence, hasOpenTask: boolean): boolean {
  if (!hasOpenTask) return false;
  return presence === "assigned" || presence === "working" || presence === "waiting" || presence === "error";
}
