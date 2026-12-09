/**
 * Administrator-managed bank transfer accounts.
 *
 * Checkout shows active accounts only. Disabling an account hides it from
 * new orders and leaves payments that already point at it unchanged.
 */

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";

const AccountSchema = z.object({
  name: z.string().trim().min(2).max(80),
  accountHolder: z.string().trim().min(2).max(120),
  bankName: z.string().trim().min(2).max(120),
  iban: z.string().trim().min(8).max(42),
  instructions: z.string().trim().max(2000).optional(),
  active: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
});

export type TransferAccountInput = z.infer<typeof AccountSchema>;

export interface PublicTransferAccount {
  id: string;
  name: string;
  accountHolder: string;
  bankName: string;
  iban: string;
  instructions: string | null;
  active: boolean;
  sortOrder: number;
}

export class TransferAccountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransferAccountError";
  }
}

function missingTable(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2021"
  );
}

function toPublic(row: {
  id: string;
  name: string;
  accountHolder: string;
  bankName: string;
  iban: string;
  instructions: string | null;
  active: boolean;
  sortOrder: number;
}): PublicTransferAccount {
  return {
    id: row.id,
    name: row.name,
    accountHolder: row.accountHolder,
    bankName: row.bankName,
    iban: row.iban,
    instructions: row.instructions,
    active: row.active,
    sortOrder: row.sortOrder,
  };
}

export async function listTransferAccounts(): Promise<PublicTransferAccount[]> {
  try {
    const rows = await prisma.transferAccount.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    return rows.map(toPublic);
  } catch (error) {
    if (missingTable(error)) return [];
    throw error;
  }
}

export async function listActiveTransferAccounts(): Promise<PublicTransferAccount[]> {
  const rows = await listTransferAccounts();
  return rows.filter((row) => row.active);
}

export function parseTransferAccount(input: unknown): TransferAccountInput {
  const parsed = AccountSchema.safeParse(input);
  if (!parsed.success) {
    throw new TransferAccountError(parsed.error.issues[0]?.message ?? "Invalid transfer account.");
  }
  return parsed.data;
}

export async function createTransferAccount(
  raw: unknown,
  actorId?: string | null,
): Promise<PublicTransferAccount> {
  const input = parseTransferAccount(raw);
  const row = await prisma.transferAccount.create({
    data: {
      name: input.name,
      accountHolder: input.accountHolder,
      bankName: input.bankName,
      iban: input.iban.replace(/\s+/g, "").toUpperCase(),
      instructions: input.instructions?.trim() ? input.instructions.trim() : null,
      active: input.active ?? true,
      sortOrder: input.sortOrder ?? 0,
    },
  });
  await writeAuditLog({
    entityType: "TransferAccount",
    entityId: row.id,
    action: "payment.transfer_account_created",
    actorId: actorId ?? null,
    detail: { name: row.name, active: row.active },
  });
  return toPublic(row);
}

export async function updateTransferAccount(
  id: string,
  raw: unknown,
  actorId?: string | null,
): Promise<PublicTransferAccount> {
  const input = parseTransferAccount(raw);
  const existing = await prisma.transferAccount.findUnique({ where: { id } });
  if (!existing) throw new TransferAccountError("That transfer account does not exist.");
  const row = await prisma.transferAccount.update({
    where: { id },
    data: {
      name: input.name,
      accountHolder: input.accountHolder,
      bankName: input.bankName,
      iban: input.iban.replace(/\s+/g, "").toUpperCase(),
      instructions: input.instructions?.trim() ? input.instructions.trim() : null,
      active: input.active ?? existing.active,
      sortOrder: input.sortOrder ?? existing.sortOrder,
    },
  });
  await writeAuditLog({
    entityType: "TransferAccount",
    entityId: row.id,
    action: "payment.transfer_account_updated",
    actorId: actorId ?? null,
    detail: { name: row.name, active: row.active, keys: ["name", "accountHolder", "bankName", "iban", "instructions", "active"] },
  });
  return toPublic(row);
}
