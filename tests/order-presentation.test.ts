import { describe, expect, it } from "vitest";

import { orderBucket, orderWorkflowStage } from "@/lib/orders/presentation";

describe("order list presentation", () => {
  it("maps real lifecycle statuses to five understandable stages", () => {
    expect(orderWorkflowStage("AWAITING_CUSTOMER_PAYMENT")).toBe(0);
    expect(orderWorkflowStage("AWAITING_ADMIN_APPROVAL")).toBe(1);
    expect(orderWorkflowStage("AWAITING_PURCHASE_APPROVAL")).toBe(2);
    expect(orderWorkflowStage("DELIVERY_AUTHORIZED")).toBe(3);
    expect(orderWorkflowStage("COMPLETED")).toBe(4);
  });

  it("keeps exception states visible at their related workflow stage", () => {
    expect(orderWorkflowStage("PAYMENT_MISMATCH")).toBe(1);
    expect(orderWorkflowStage("PURCHASE_FAILED")).toBe(2);
    expect(orderWorkflowStage("DELIVERY_FAILED")).toBe(4);
    expect(orderWorkflowStage("CANCELLED")).toBe(-1);
  });

  it("groups orders by actual customer, review, active, and closed statuses", () => {
    expect(orderBucket("AWAITING_CUSTOMER_PAYMENT")).toBe("customer");
    expect(orderBucket("AWAITING_ADMIN_APPROVAL")).toBe("attention");
    expect(orderBucket("PAYMENT_UNDER_VERIFICATION")).toBe("attention");
    expect(orderBucket("DELIVERY_AUTHORIZED")).toBe("active");
    expect(orderBucket("SUPPLIER_CHECKING")).toBe("active");
    expect(orderBucket("COMPLETED")).toBe("closed");
  });
});
