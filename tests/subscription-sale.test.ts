import { describe, expect, it } from "vitest";
import {
  canMoveHandoff,
  canRetryDeliveryEmail,
  customerSaleStage,
  isPlanSku,
  planCheckoutHref,
  planSku,
} from "@/lib/workflow/subscription-sale";
import { planById } from "@/lib/storefront/nax-offering";

describe("subscription sale stages", () => {
  it("keeps the four plan prices and opens buy-now checkout", () => {
    expect(planById("daily")?.priceSar).toBe(25);
    expect(planById("monthly-basic")?.priceSar).toBe(139);
    expect(planById("monthly-advanced")?.priceSar).toBe(199);
    expect(planById("monthly-professional")?.priceSar).toBe(269);
    expect(planCheckoutHref("monthly-advanced")).toBe("/storefront/checkout?plan=monthly-advanced");
    expect(isPlanSku(planSku("daily"))).toBe(true);
    expect(isPlanSku("JT-1")).toBe(false);
  });

  it("does not treat a receipt as a confirmed payment", () => {
    expect(
      customerSaleStage({
        orderStatus: "TRANSFER_REPORTED",
        paymentStatus: "RECEIPT_UPLOADED",
        receiptCount: 1,
        transferReference: "ISOTEST-REF",
        handoffStatus: null,
        emailStatus: null,
      }),
    ).toBe("RECEIPT_UPLOADED");
  });

  it("walks preparation only after payment approval and keeps a failed email on the same delivery", () => {
    expect(
      customerSaleStage({
        orderStatus: "PAYMENT_APPROVED",
        paymentStatus: "ADMIN_APPROVED",
        receiptCount: 1,
        transferReference: "ISOTEST-REF",
        handoffStatus: null,
        emailStatus: null,
      }),
    ).toBe("PAYMENT_CONFIRMED");
    expect(canMoveHandoff("none", "ready")).toBe(false);
    expect(canMoveHandoff("draft", "ready")).toBe(true);
    expect(canMoveHandoff("ready", "delivered")).toBe(true);
    expect(canMoveHandoff("delivered", "draft")).toBe(false);
    expect(
      customerSaleStage({
        orderStatus: "DELIVERED",
        paymentStatus: "ADMIN_APPROVED",
        receiptCount: 1,
        transferReference: "ISOTEST-REF",
        handoffStatus: "delivered",
        emailStatus: "failed",
      }),
    ).toBe("DELIVERY_FAILED");
    expect(canRetryDeliveryEmail("failed")).toBe(true);
    expect(canRetryDeliveryEmail("disabled")).toBe(true);
    expect(canRetryDeliveryEmail("pending")).toBe(true);
    expect(canRetryDeliveryEmail("sent")).toBe(false);
    expect(canRetryDeliveryEmail(null)).toBe(false);
  });
});
