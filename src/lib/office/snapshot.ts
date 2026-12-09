/**
 * The office snapshot contract.
 *
 * This module is safe to import from the client. It does not touch the
 * database. The server loaders in `data.ts` produce this shape, and the
 * browser refuses a payload that does not match it.
 */

import type { OfficeEmployee, OfficeMetrics, OfficeTask } from "@/lib/types";

/** How often the open office asks for a new snapshot. */
export const DEFAULT_OFFICE_POLL_INTERVAL_MS = 15_000;

/**
 * One line of recent company activity.
 *
 * The audit payload is intentionally absent. It can hold customer and
 * payment detail the office does not show.
 */
export interface OfficeActivityItem {
  id: string;
  action: string;
  actorName: string | null;
  /** The actor's role, so the screen can show the name in the active language. */
  actorRole: string | null;
  createdAt: string;
}

/**
 * Everything the office renders, read at one moment.
 */
export interface OfficeSnapshot {
  generatedAt: string;
  employees: OfficeEmployee[];
  metrics: OfficeMetrics;
  tasks: OfficeTask[];
  activity: OfficeActivityItem[];
}

/**
 * Keys that do not belong in an office payload.
 *
 * A response that carries any of these is rejected, and the scene keeps
 * the last good snapshot.
 */
const FORBIDDEN_SNAPSHOT_KEYS = [
  "email",
  "password",
  "passwordHash",
  "phone",
  "internalNotes",
  "activationCode",
  "detail",
  "token",
  "secret",
  "customerEmail",
] as const;

function containsForbiddenKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsForbiddenKey);
  if (!value || typeof value !== "object") return false;

  return Object.entries(value).some(
    ([key, child]) =>
      (FORBIDDEN_SNAPSHOT_KEYS as readonly string[]).includes(key) || containsForbiddenKey(child),
  );
}

function isMetrics(value: unknown): value is OfficeMetrics {
  if (!value || typeof value !== "object") return false;
  const metrics = value as Record<string, unknown>;

  return (
    typeof metrics.totalOrders === "number" &&
    typeof metrics.completedOrders === "number" &&
    typeof metrics.pendingOrders === "number" &&
    typeof metrics.totalCustomers === "number" &&
    typeof metrics.currency === "string"
  );
}

/**
 * Whether a payload is an office snapshot the scene can apply.
 */
export function isOfficeSnapshot(value: unknown): value is OfficeSnapshot {
  if (!value || typeof value !== "object") return false;
  if (containsForbiddenKey(value)) return false;

  const record = value as Record<string, unknown>;

  return (
    typeof record.generatedAt === "string" &&
    Array.isArray(record.employees) &&
    Array.isArray(record.tasks) &&
    Array.isArray(record.activity) &&
    isMetrics(record.metrics)
  );
}
