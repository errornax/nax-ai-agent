/**
 * Who may see a subscription order's private fields.
 *
 * The order number is not a credential. Transfer details, personal data,
 * receipts and activation codes stay behind the customer's access code, and
 * an activation code stays behind the existing prepare or deliver permission.
 */

import { accessCodesMatch } from "@/lib/receipts/inspect";

/** Permissions that already prepare or release a subscription. */
export const ACTIVATION_VIEW_PERMISSIONS = ["orders.update", "deliveries.authorize"] as const;

export function customerAccessGranted(
  storedCode: string | null | undefined,
  suppliedCode: string | null | undefined,
): boolean {
  if (!storedCode || !suppliedCode || suppliedCode.trim().length === 0) return false;
  return accessCodesMatch(storedCode, suppliedCode);
}

export function customerMaySeeActivation(input: {
  accessGranted: boolean;
  handoffStatus: string | null;
}): boolean {
  return input.accessGranted && input.handoffStatus === "delivered";
}

export function roleMaySeeActivationCode(permissions: readonly string[]): boolean {
  return ACTIVATION_VIEW_PERMISSIONS.some((permission) => permissions.includes(permission));
}
