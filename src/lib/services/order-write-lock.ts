/**
 * Serialises business writes for one order on PostgreSQL.
 *
 * Lock order, inside a single interactive transaction:
 * 1. `SET LOCAL lock_timeout` so a waiter stops instead of waiting forever.
 * 2. `SELECT "id" FROM "Order" WHERE "id" = $1 FOR UPDATE`.
 *    This helper locks that one order row and no other row.
 * 3. The callback reads and writes that order and its child rows.
 *
 * Callers take this lock before locking any child row of the order, and they
 * do not lock a second order inside the callback. That order avoids a deadlock
 * between two requests. A thrown error leaves the transaction, so Prisma rolls
 * the business writes and the audit rows back together. The callback must not
 * make a network call while this lock is held.
 *
 * A missing order throws `OrderLockError` before the callback runs.
 */

import { prisma, type Prisma } from "@/lib/prisma";

export type OrderTx = Prisma.TransactionClient;

/** How long a second writer waits for the order row before PostgreSQL reports the lock. */
export const ORDER_LOCK_TIMEOUT = "8000ms";

export class OrderLockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrderLockError";
  }
}

export async function withOrderWriteLock<T>(
  orderId: string,
  run: (tx: OrderTx) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET LOCAL lock_timeout = '8000ms'`;

      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE
      `;

      if (locked.length !== 1) {
        throw new OrderLockError("That order does not exist.");
      }

      return run(tx);
    },
    { maxWait: 8000, timeout: 20000 },
  );
}

/**
 * Lock one bank transaction row.
 *
 * Call this on its own transaction when the statement row has no order.
 * Inside `withOrderWriteLock`, use `lockBankTransactionRow` instead. The
 * order row is always locked before the bank row.
 */
export async function withBankTransactionLock<T>(
  transactionId: string,
  run: (tx: OrderTx) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET LOCAL lock_timeout = '8000ms'`;
      await lockBankTransactionRow(tx, transactionId);
      return run(tx);
    },
    { maxWait: 8000, timeout: 20000 },
  );
}

export async function lockBankTransactionRow(tx: OrderTx, transactionId: string): Promise<void> {
  const locked = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "BankTransaction" WHERE "id" = ${transactionId} FOR UPDATE
  `;

  if (locked.length !== 1) {
    throw new OrderLockError("That bank transaction does not exist.");
  }
}
