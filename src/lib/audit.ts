/**
 * Audit trail.
 *
 * Absolute rule 14: every business action must be persisted and auditable.
 *
 * `writeAuditLog` is the single entry point for recording a business action.
 * It deliberately takes a plain, serialisable payload so the audit record can
 * never leak a live Prisma transaction object or a secret.
 */

import { prisma, type Prisma } from "@/lib/prisma";

type AuditDb = Prisma.TransactionClient | typeof prisma;

export interface AuditInput {
  entityType: string;
  entityId: string;
  action: string;
  actorId?: string | null;
  orderId?: string | null;
  detail?: Record<string, unknown>;
}

export interface AuditRecord {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  actorId: string | null;
  orderId: string | null;
  detail: Record<string, unknown>;
  createdAt: Date;
}

/**
 * Serialise a value into something safe to store as JSON.
 * Dates become ISO strings, BigInt becomes a string, and anything circular
 * becomes "[unserialisable]".
 */
function toSafeJson(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "function") return "[function]";
  if (typeof value !== "object") return value;

  if (Array.isArray(value)) return value.map(toSafeJson);

  try {
    return JSON.parse(JSON.stringify(value, (_key, v) => (typeof v === "bigint" ? v.toString() : v)));
  } catch {
    return "[unserialisable]";
  }
}

export async function writeAuditLog(input: AuditInput, db: AuditDb = prisma): Promise<AuditRecord> {
  const detail = toSafeJson(input.detail ?? {}) as Record<string, unknown>;

  const row = await db.auditLog.create({
    data: {
      entityType: input.entityType,
      entityId: input.entityId,
      action: input.action,
      actorId: input.actorId ?? null,
      orderId: input.orderId ?? null,
      detail: JSON.stringify(detail),
    },
  });

  return {
    id: row.id,
    entityType: row.entityType,
    entityId: row.entityId,
    action: row.action,
    actorId: row.actorId,
    orderId: row.orderId,
    detail,
    createdAt: row.createdAt,
  };
}

/** Read the audit history for a single entity, newest first. */
export async function readAuditHistory(
  entityType: string,
  entityId: string,
): Promise<AuditRecord[]> {
  const rows = await prisma.auditLog.findMany({
    where: { entityType, entityId },
    orderBy: { createdAt: "desc" },
  });

  return rows.map((row) => ({
    id: row.id,
    entityType: row.entityType,
    entityId: row.entityId,
    action: row.action,
    actorId: row.actorId,
    orderId: row.orderId,
    detail: (() => {
      try {
        return JSON.parse(row.detail) as Record<string, unknown>;
      } catch {
        return {};
      }
    })(),
    createdAt: row.createdAt,
  }));
}

/** Read the full audit trail for an order, newest first. */
export async function readOrderAuditHistory(orderId: string): Promise<AuditRecord[]> {
  const rows = await prisma.auditLog.findMany({
    where: { orderId },
    orderBy: { createdAt: "desc" },
  });

  return rows.map((row) => ({
    id: row.id,
    entityType: row.entityType,
    entityId: row.entityId,
    action: row.action,
    actorId: row.actorId,
    orderId: row.orderId,
    detail: (() => {
      try {
        return JSON.parse(row.detail) as Record<string, unknown>;
      } catch {
        return {};
      }
    })(),
    createdAt: row.createdAt,
  }));
}
