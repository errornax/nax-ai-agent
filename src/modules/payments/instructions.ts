/**
 * Payment instructions.
 *
 * Bank details are administrator-configured and stored in `SystemSetting`.
 * Nothing is ever invented: when the settings are absent the UI reports that
 * instructions are pending rather than displaying placeholder IBANs.
 */

import { prisma } from "@/lib/prisma";

export const SETTING_KEYS = {
  accountHolder: "payment.account_holder",
  bankName: "payment.bank_name",
  iban: "payment.iban",
  authorizedIdentifier: "payment.authorized_identifier",
  transferInstructions: "payment.transfer_instructions",
  supportContact: "payment.support_contact",
} as const;

export interface PaymentInstructions {
  configured: boolean;
  accountHolder: string | null;
  bankName: string | null;
  iban: string | null;
  authorizedIdentifier: string | null;
  transferInstructions: string | null;
  supportContact: string | null;
}

/** Read the configured payment instructions. */
export async function getPaymentInstructions(): Promise<PaymentInstructions> {
  const rows = await prisma.systemSetting.findMany({
    where: { key: { in: Object.values(SETTING_KEYS) } },
  });

  const byKey = new Map(rows.map((row) => [row.key, row.value]));

  const instructions: PaymentInstructions = {
    configured: false,
    accountHolder: byKey.get(SETTING_KEYS.accountHolder) ?? null,
    bankName: byKey.get(SETTING_KEYS.bankName) ?? null,
    iban: byKey.get(SETTING_KEYS.iban) ?? null,
    authorizedIdentifier: byKey.get(SETTING_KEYS.authorizedIdentifier) ?? null,
    transferInstructions: byKey.get(SETTING_KEYS.transferInstructions) ?? null,
    supportContact: byKey.get(SETTING_KEYS.supportContact) ?? null,
  };

  // An instruction set is only usable when the essential fields are present.
  instructions.configured = Boolean(
    instructions.accountHolder &&
      instructions.bankName &&
      instructions.iban &&
      instructions.authorizedIdentifier,
  );

  return instructions;
}

/** Persist payment instructions. Only a permitted administrator may call this. */
export async function savePaymentInstructions(
  instructions: Partial<PaymentInstructions>,
  actorId?: string | null,
): Promise<void> {
  const entries: Array<[string, string | null]> = [];

  if (instructions.accountHolder !== undefined) {
    entries.push([SETTING_KEYS.accountHolder, instructions.accountHolder]);
  }
  if (instructions.bankName !== undefined) {
    entries.push([SETTING_KEYS.bankName, instructions.bankName]);
  }
  if (instructions.iban !== undefined) {
    entries.push([SETTING_KEYS.iban, instructions.iban]);
  }
  if (instructions.authorizedIdentifier !== undefined) {
    entries.push([SETTING_KEYS.authorizedIdentifier, instructions.authorizedIdentifier]);
  }
  if (instructions.transferInstructions !== undefined) {
    entries.push([SETTING_KEYS.transferInstructions, instructions.transferInstructions]);
  }
  if (instructions.supportContact !== undefined) {
    entries.push([SETTING_KEYS.supportContact, instructions.supportContact]);
  }

  for (const [key, value] of entries) {
    await prisma.systemSetting.upsert({
      where: { key },
      update: { value: value ?? "", category: "payment" },
      create: { key, value: value ?? "", category: "payment" },
    });
  }

  await prisma.auditLog.create({
    data: {
      entityType: "SystemSetting",
      entityId: "payment_instructions",
      action: "payment.instructions_updated",
      actorId: actorId ?? null,
      // Only the keys that changed are recorded — never the IBAN itself.
      detail: JSON.stringify({ keys: entries.map(([key]) => key) }),
    },
  });
}
