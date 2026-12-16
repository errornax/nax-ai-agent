/**
 * Shared view types used by both server components and the 3D scene.
 * Kept free of Prisma imports so the client bundle stays small.
 */

export type AgentStatus = "idle" | "working" | "waiting" | "offline" | "error";

export interface EmployeeAvatarConfig {
  skin?: string;
  suit?: string;
  hair?: string;
  height?: number;
}

/**
 * What an employee is doing in the office.
 *
 * This drives which animation plays. `meeting` and `on_break` place the
 * employee in the boardroom and the break area; the rest keep them at their
 * own workstation.
 */
export type OfficeActivity =
  | "working"
  | "reading"
  | "reviewing"
  | "meeting"
  | "discussing"
  | "on_break"
  | "waiting"
  | "idle";

export interface OfficeEmployee {
  id: string;
  name: string;
  role: string;
  title: string;
  agentStatus: AgentStatus;
  currentTask: string | null;
  accentColor: string;
  statusColor: string;
  avatar: EmployeeAvatarConfig;
  /** The employee's stored avatar record, verbatim, for the 3D character. */
  rawAvatar: string | null;
  x: number;
  z: number;
  rotationY: number;
  workstationLabel: string;
  /** What the employee is doing, for the animation and the profile panel. */
  activity: OfficeActivity;
  /** The department the employee belongs to. */
  departmentId: string;
  /** The department's English name. */
  departmentLabel: string;
  /** The department's Arabic name. */
  departmentLabelAr: string;
  /** The number of tasks assigned to the employee. */
  taskCount: number;
  /** The number of those tasks that are complete. */
  completedTaskCount: number;
  /** The titles of the employee's assigned, unfinished tasks. */
  taskTitles: string[];
  /** The titles of the employee's recently completed tasks. */
  recentTaskTitles: string[];
  /** The title of the meeting the employee is in, when they are in one. */
  meetingTitle: string | null;
  /**
   * The settled office state derived from stored tasks.
   * `moving` is applied by the scene while the character is between points.
   */
  presence: "idle" | "assigned" | "moving" | "working" | "waiting" | "completed" | "error";
  /** Whether the stored task puts the employee at the workstation. */
  atWork: boolean;
  /** Most recent successful task completion, from the persisted task row. */
  lastCompletedAt: string | null;
  /** Sanitized failure result for the selected failed task, when present. */
  failureDetail: string | null;
  homeX: number;
  homeZ: number;
  workX: number;
  workZ: number;
  /** The open task's kind, when the employee has one. */
  taskKind: string | null;
  /** The open task's stored status, when the employee has one. */
  taskStatus: string | null;
  /** The order reference on that task, when the task is linked to an order. */
  orderReference: string | null;
}

/**
 * A task shown in the office dashboard.
 */
export interface OfficeTask {
  id: string;
  title: string;
  status: string;
  priority: string;
  kind: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

/**
 * The live company metrics shown on the office screens.
 *
 * Every figure here is a real count from the database. Where a figure cannot
 * be computed, the field is null and the screen says so, rather than
 * inventing a number.
 */
export interface OfficeMetrics {
  /** Total orders ever placed. */
  totalOrders: number;
  /** Total customers. */
  totalCustomers: number;
  /** Orders that have reached a completed state. */
  completedOrders: number;
  /** Orders still in progress. */
  pendingOrders: number;
  /** Total employees. */
  totalEmployees: number;
  /** Tasks that are pending. */
  pendingTasks: number;
  /** Tasks that are in progress. */
  activeTasks: number;
  /** Tasks that are complete. */
  completedTasks: number;
  /** Approvals waiting for a decision. */
  pendingApprovals: number;
  /** Approvals that were granted. */
  approvedApprovals: number;
  /** Approvals that were refused. */
  rejectedApprovals: number;
  /** Quality inspections that failed. */
  openRiskAlerts: number;
  /** Quality inspections that are awaiting review. */
  pendingQualityReviews: number;
  /** Payments that reached ADMIN_APPROVED. */
  verifiedRevenue: string;
  /** Payments that were rejected or never verified. */
  outstandingRevenue: string;
  /** The currency of the revenue figures. */
  currency: string;
  /** Deliveries that have been recorded. */
  completedDeliveries: number;
  /** Notifications that have not been read. */
  unreadAlerts: number;
}

export interface OrderSummary {
  id: string;
  reference: string;
  customerName: string;
  customerEmail: string;
  status: string;
  totalAmount: number;
  currency: string;
  createdAt: string;
}

export interface AuditSummary {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorName: string | null;
  orderReference: string | null;
  detail: Record<string, unknown>;
  createdAt: string;
}

/** Accent colour per employee role, used in the UI and the 3D scene. */
export const ROLE_COLORS: Record<string, string> = {
  ceo: "#2f6b52",
  customer_operations: "#4a7c8c",
  supplier_research: "#5b7f5f",
  purchasing: "#a5703f",
  digital_delivery: "#5a6b8c",
  quality_assurance: "#8c5b5b",
  finance: "#8a7a4e",
};

export const STATUS_COLORS: Record<string, string> = {
  idle: "#8a8a80",
  assigned: "#4a7c8c",
  moving: "#3d6f8f",
  working: "#3f8f68",
  waiting: "#c08a3e",
  completed: "#3f8f68",
  offline: "#9a9a92",
  error: "#b4564f",
};
