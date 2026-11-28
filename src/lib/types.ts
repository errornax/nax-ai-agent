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
  x: number;
  z: number;
  rotationY: number;
  workstationLabel: string;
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
  ceo: "#38bdf8",
  customer_operations: "#f472b6",
  supplier_research: "#34d399",
  purchasing: "#fbbf24",
  digital_delivery: "#a78bfa",
  quality_assurance: "#fb7185",
  finance: "#60a5fa",
};

export const STATUS_COLORS: Record<string, string> = {
  idle: "#38bdf8",
  working: "#34d399",
  waiting: "#fbbf24",
  offline: "#64748b",
  error: "#f87171",
};
