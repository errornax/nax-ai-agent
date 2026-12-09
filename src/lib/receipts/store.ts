/**
 * Private receipt bytes.
 *
 * The bytes live in a PostgreSQL large object. The receipt row stores only
 * an internal pointer. There is no public URL and no file under `public`.
 * The large object is created in the same transaction as the receipt row,
 * so a failed write does not leave the object behind.
 */

import { prisma, type Prisma } from "@/lib/prisma";

type ReceiptDb = Prisma.TransactionClient;

const POINTER_PREFIX = "pglo:";

export function isStoredReceiptPointer(storagePath: string): boolean {
  return /^pglo:\d+$/.test(storagePath);
}

/**
 * Store receipt bytes and return the private pointer.
 *
 * The caller must already be inside the order transaction.
 */
export async function storeReceiptObject(tx: ReceiptDb, bytes: Buffer): Promise<string> {
  const rows = await tx.$queryRaw<Array<{ oid: string | number | null }>>`
    SELECT lo_from_bytea(0, decode(${bytes.toString("hex")}, 'hex'))::text AS oid
  `;
  const oid = rows[0]?.oid;
  if (oid == null || !/^\d+$/.test(String(oid))) {
    throw new Error("The receipt could not be stored.");
  }
  return `${POINTER_PREFIX}${oid}`;
}

/** Read receipt bytes. A missing or rolled-back object returns null. */
export async function readReceiptObject(storagePath: string): Promise<Buffer | null> {
  if (!isStoredReceiptPointer(storagePath)) return null;
  const oid = storagePath.slice(POINTER_PREFIX.length);

  try {
    const rows = await prisma.$queryRaw<Array<{ data: Buffer | Uint8Array | null }>>`
      SELECT lo_get(${oid}::oid) AS data
    `;
    const data = rows[0]?.data;
    if (!data) return null;
    return Buffer.isBuffer(data) ? data : Buffer.from(data);
  } catch {
    return null;
  }
}

/** Remove a stored object after its receipt row is going away. */
export async function deleteReceiptObject(storagePath: string): Promise<void> {
  if (!isStoredReceiptPointer(storagePath)) return;
  const oid = storagePath.slice(POINTER_PREFIX.length);
  try {
    await prisma.$executeRaw`SELECT lo_unlink(${oid}::oid)`;
  } catch {
    // The object is already gone. Cleanup must not hide the original result.
  }
}
