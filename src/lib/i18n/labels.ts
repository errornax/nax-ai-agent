import { translate } from "./locale";
import { catalogues, type Locale, type TranslationKey } from "./translations";

function fromCatalogue(locale: Locale, key: string, fallback: string): string {
  if (Object.prototype.hasOwnProperty.call(catalogues.en, key)) {
    return translate(locale, key as TranslationKey);
  }
  return fallback;
}

/** Display label for an order workflow status. The stored code is unchanged. */
export function orderStatusLabel(locale: Locale, status: string): string {
  return fromCatalogue(locale, `orderStatus.${status}`, status);
}

/** Display label for a payment status code. */
export function paymentStatusLabel(locale: Locale, status: string): string {
  return fromCatalogue(locale, `paymentStatus.${status}`, status);
}

/** Display label for an administrator role code. */
export function accountRoleLabel(locale: Locale, role: string): string {
  return fromCatalogue(locale, `role.account.${role}`, role);
}

/** Display label for an employee agent status. */
export function agentStatusLabel(locale: Locale, status: string): string {
  return fromCatalogue(locale, `status.${status}`, status);
}

/** Display label for a customer record status. */
export function customerStatusLabel(locale: Locale, status: string): string {
  return fromCatalogue(locale, `customerStatus.${status}`, status);
}

/** Customer-facing stage label. The stage key comes from the workflow map. */
export function customerStageText(locale: Locale, stageKey: string): string {
  return fromCatalogue(locale, `stage.customer.${stageKey}`, stageKey);
}

export function approvalStageLabel(locale: Locale, stage: string): string {
  return fromCatalogue(locale, `stage.approval.${stage}`, stage);
}

export function productTypeLabel(locale: Locale, productType: string): string {
  return fromCatalogue(locale, `productType.${productType}`, productType);
}

export function decisionLabel(locale: Locale, decision: string): string {
  return fromCatalogue(locale, `decision.${decision}`, decision);
}

/** Display label for a stored record status such as pending, verified, or completed. */
export function recordStatusLabel(locale: Locale, status: string): string {
  return fromCatalogue(locale, `record.${status}`, status);
}

/** Display label for a supplier or catalogue stock code. The stored code is unchanged. */
export function stockStatusLabel(locale: Locale, status: string): string {
  switch (status) {
    case "in_stock":
      return translate(locale, "supplier.inStock");
    case "out_of_stock":
      return translate(locale, "supplier.outOfStock");
    case "unlimited":
      return translate(locale, "supplier.unlimited");
    case "unknown":
      return translate(locale, "supplier.unknownStock");
    case "not_listed":
      return translate(locale, "product.notListed");
    default:
      return status;
  }
}

/** Display label for a payment verification method. Unknown codes stay as stored. */
export function verificationMethodLabel(locale: Locale, method: string): string {
  return fromCatalogue(locale, `verify.${method}`, method);
}
