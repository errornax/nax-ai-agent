/**
 * Persistence for OrderEmailNotice.
 *
 * Inserts use the unique (orderId, kind) constraint. Claims are one
 * conditional update. Nothing here opens a network connection.
 */

import { randomUUID } from "node:crypto";
import { appConfig } from "@/config";
import { prisma, type Prisma } from "@/lib/prisma";
import type { NoticeStatus } from "@/lib/email/outbox-policy";
import { CLAIM_EXPIRY_MS, ORDER_NOTICE_KIND } from "@/lib/email/outbox-policy";

type NoticeDb = Prisma.TransactionClient | typeof prisma;

export interface StoredNotice {
  id: string;
  orderId: string;
  kind: string;
  recipient: string;
  status: NoticeStatus;
  attempts: number;
  nextAttemptAt: Date | null;
  lastAttemptAt: Date | null;
  claimId: string | null;
  claimedAt: Date | null;
  providerMessageId: string | null;
  failureReason: string | null;
}

export async function orderEmailNoticeTableExists(): Promise<boolean> {
  const rows = await prisma.$queryRaw<Array<{ name: string | null }>>`
    SELECT to_regclass('public."OrderEmailNotice"')::text AS name
  `;
  return Boolean(rows[0]?.name);
}

export async function insertOrderEmailNotice(
  tx: Prisma.TransactionClient,
  input: { orderId: string; recipient?: string },
): Promise<{ id: string | null; created: boolean }> {
  const id = randomUUID();
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    INSERT INTO "OrderEmailNotice" (
      "id", "orderId", "kind", "recipient", "status", "attempts",
      "nextAttemptAt", "lastAttemptAt", "claimId", "claimedAt",
      "providerMessageId", "failureReason", "createdAt", "updatedAt"
    )
    VALUES (
      ${id},
      ${input.orderId},
      ${ORDER_NOTICE_KIND},
      ${input.recipient ?? appConfig.administratorEmail},
      'pending',
      0,
      NULL,
      NULL,
      NULL,
      NULL,
      NULL,
      NULL,
      NOW(),
      NOW()
    )
    ON CONFLICT ("orderId", "kind") DO NOTHING
    RETURNING "id"
  `;
  return { id: rows[0]?.id ?? null, created: rows.length === 1 };
}

export async function readOrderEmailNotice(orderId: string, db: NoticeDb = prisma): Promise<StoredNotice | null> {
  const rows = await db.$queryRaw<StoredNotice[]>`
    SELECT "id", "orderId", "kind", "recipient", "status", "attempts",
           "nextAttemptAt", "lastAttemptAt", "claimId", "claimedAt",
           "providerMessageId", "failureReason"
    FROM "OrderEmailNotice"
    WHERE "orderId" = ${orderId} AND "kind" = ${ORDER_NOTICE_KIND}
  `;
  return rows[0] ? normalise(rows[0]) : null;
}

export async function claimOrderEmailNotice(orderId: string): Promise<StoredNotice | null> {
  const claimId = randomUUID();
  const rows = await prisma.$queryRaw<StoredNotice[]>`
    UPDATE "OrderEmailNotice"
    SET "status" = 'processing',
        "claimId" = ${claimId},
        "claimedAt" = NOW(),
        "attempts" = "attempts" + 1,
        "lastAttemptAt" = NOW(),
        "failureReason" = NULL,
        "updatedAt" = NOW()
    WHERE "orderId" = ${orderId}
      AND "kind" = ${ORDER_NOTICE_KIND}
      AND "status" IN ('pending', 'failed')
      AND "claimId" IS NULL
      AND "attempts" < 3
      AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" <= NOW())
    RETURNING "id", "orderId", "kind", "recipient", "status", "attempts",
              "nextAttemptAt", "lastAttemptAt", "claimId", "claimedAt",
              "providerMessageId", "failureReason"
  `;
  return rows[0] ? normalise(rows[0]) : null;
}

export async function claimNextDueNotice(): Promise<StoredNotice | null> {
  const claimId = randomUUID();
  const rows = await prisma.$queryRaw<StoredNotice[]>`
    WITH picked AS (
      SELECT "id"
      FROM "OrderEmailNotice"
      WHERE "status" IN ('pending', 'failed')
        AND "claimId" IS NULL
        AND "attempts" < 3
        AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" <= NOW())
      ORDER BY "createdAt" ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    UPDATE "OrderEmailNotice" AS notice
    SET "status" = 'processing',
        "claimId" = ${claimId},
        "claimedAt" = NOW(),
        "attempts" = notice."attempts" + 1,
        "lastAttemptAt" = NOW(),
        "failureReason" = NULL,
        "updatedAt" = NOW()
    FROM picked
    WHERE notice."id" = picked."id"
    RETURNING notice."id", notice."orderId", notice."kind", notice."recipient",
              notice."status", notice."attempts", notice."nextAttemptAt",
              notice."lastAttemptAt", notice."claimId", notice."claimedAt",
              notice."providerMessageId", notice."failureReason"
  `;
  return rows[0] ? normalise(rows[0]) : null;
}

/** An expired claim becomes uncertain. It is not returned to the send queue. */
export async function expireProcessingClaims(): Promise<number> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    UPDATE "OrderEmailNotice"
    SET "status" = 'uncertain',
        "failureReason" = 'The send was interrupted before its result was recorded.',
        "claimId" = NULL,
        "claimedAt" = NULL,
        "nextAttemptAt" = NULL,
        "updatedAt" = NOW()
    WHERE "status" = 'processing'
      AND "claimedAt" IS NOT NULL
    AND "claimedAt" <= NOW() - ((${CLAIM_EXPIRY_MS})::int * INTERVAL '1 millisecond')
    RETURNING "id"
  `;
  return rows.length;
}

export async function finishClaim(input: {
  id: string;
  claimId: string;
  status: NoticeStatus;
  providerMessageId: string | null;
  failureReason: string | null;
  nextAttemptAt: Date | null;
}): Promise<boolean> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    UPDATE "OrderEmailNotice"
    SET "status" = ${input.status},
        "providerMessageId" = ${input.providerMessageId},
        "failureReason" = ${input.failureReason},
        "nextAttemptAt" = ${input.nextAttemptAt},
        "claimId" = NULL,
        "claimedAt" = NULL,
        "updatedAt" = NOW()
    WHERE "id" = ${input.id}
      AND "claimId" = ${input.claimId}
      AND "status" = 'processing'
    RETURNING "id"
  `;
  return rows.length === 1;
}

/** Rows that need a person. This does not claim them and does not send them. */
export async function listNoticesAwaitingReview(limit = 50): Promise<StoredNotice[]> {
  const rows = await prisma.$queryRaw<StoredNotice[]>`
    SELECT "id", "orderId", "kind", "recipient", "status", "attempts",
           "nextAttemptAt", "lastAttemptAt", "claimId", "claimedAt",
           "providerMessageId", "failureReason"
    FROM "OrderEmailNotice"
    WHERE "status" IN ('uncertain', 'dead_letter')
    ORDER BY "updatedAt" ASC
    LIMIT ${limit}
  `;
  return rows.map(normalise);
}

function normalise(row: StoredNotice): StoredNotice {
  return {
    ...row,
    attempts: Number(row.attempts),
    nextAttemptAt: row.nextAttemptAt ? new Date(row.nextAttemptAt) : null,
    lastAttemptAt: row.lastAttemptAt ? new Date(row.lastAttemptAt) : null,
    claimedAt: row.claimedAt ? new Date(row.claimedAt) : null,
    status: row.status,
  };
}
