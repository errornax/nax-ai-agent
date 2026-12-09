/**
 * Localized display for known API error strings.
 *
 * The route still returns the English sentence. This map is used only when
 * the interface shows that sentence. An unknown message is returned unchanged.
 */

import { translate } from "./locale";
import type { Locale, TranslationKey } from "./translations";

const API_ERROR_KEYS = {
  "Invalid request token.": "error.api.invalidToken",
  "Invalid request token. Please reload the page and try again.": "error.api.invalidTokenReload",
  "Invalid request body.": "error.api.invalidBody",
  "Invalid note.": "error.api.invalidNote",
  "Invalid request.": "error.api.invalidRequest",
  "Customer not found.": "error.api.customerNotFound",
  "Expected a file upload.": "error.api.expectedFile",
  "No file was uploaded.": "error.api.noFile",
  "A statement file may be at most 10 MB.": "error.api.fileTooLarge",
  "Invalid verification details.": "error.api.invalidVerification",
  "That payment does not exist.": "error.api.paymentMissing",
  "Unknown approval gate.": "error.api.unknownGate",
  "This account is not linked to an employee record, so its decisions cannot be attributed.":
    "error.api.unlinkedDecision",
  "This account is not linked to an employee record, so its actions cannot be attributed.":
    "error.api.unlinkedAction",
  "Invalid decision.": "error.api.invalidDecision",
  "That price change was not found.": "error.api.priceChangeMissing",
  "That price change has already been reviewed.": "error.api.priceChangeReviewed",
  "Please provide the transfer details.": "error.api.transferDetails",
  "Unknown payment method.": "error.api.unknownPaymentMethod",
  "That order does not exist.": "error.api.orderMissing",
  "Your cart is empty.": "error.api.cartEmpty",
  "Could not place the order.": "error.api.orderFailed",
  "Cart not found.": "error.api.cartMissing",
  "Authentication is required.": "error.api.authRequired",
  "You do not have permission to do that.": "error.api.forbidden",
  "This session is no longer valid.": "error.api.sessionEnded",
  "This account cannot be used.": "error.api.accountUnusable",
  "Invalid email or password.": "error.api.invalidCredentials",
  "This account has been deactivated. Contact the system owner.": "error.api.accountInactive",
  "Too many failed attempts. Please wait before trying again, or contact the system owner.":
    "error.api.locked",
} as const satisfies Record<string, TranslationKey>;

export type KnownApiError = keyof typeof API_ERROR_KEYS;

export function knownApiErrors(): readonly KnownApiError[] {
  return Object.keys(API_ERROR_KEYS) as KnownApiError[];
}

export function localizeApiError(locale: Locale, message: string): string;
export function localizeApiError(locale: Locale, message: string | null | undefined): string | null;
export function localizeApiError(locale: Locale, message: string | null | undefined): string | null {
  if (!message) return null;
  const key = API_ERROR_KEYS[message as KnownApiError];
  if (!key) return message;
  return translate(locale, key);
}
