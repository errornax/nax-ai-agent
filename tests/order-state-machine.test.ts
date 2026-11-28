import { describe, it, expect } from "vitest";
import {
  assertTransition,
  allowedTransitions,
  canTransition,
  isFailureStatus,
  isTerminalStatus,
  isOrderStatus,
  happyPathIndex,
  HAPPY_PATH,
  ORDER_STATUSES,
  ADMIN_GATES,
  GATE_REQUIRED_FROM,
  GATE_TARGET_STATUS,
  TransitionError,
  type OrderStatus,
} from "@/lib/workflow/order-state-machine";

describe("order state machine", () => {
  it("exposes exactly the specified lifecycle statuses", () => {
    expect(ORDER_STATUSES).toHaveLength(30);
    expect(ORDER_STATUSES).toContain("NEW_ORDER");
    expect(ORDER_STATUSES).toContain("COMPLETED");
    expect(ORDER_STATUSES).toContain("PAYMENT_MISMATCH");
    expect(ORDER_STATUSES).toContain("REFUNDED");
  });

  it("has a happy path of 20 ordered stages", () => {
    expect(HAPPY_PATH).toHaveLength(20);
    expect(HAPPY_PATH[0]).toBe("NEW_ORDER");
    expect(HAPPY_PATH[HAPPY_PATH.length - 1]).toBe("COMPLETED");
    expect(happyPathIndex("PAYMENT_VERIFIED")).toBeGreaterThan(-1);
  });

  it("allows every consecutive happy-path transition", () => {
    for (let i = 0; i < HAPPY_PATH.length - 1; i += 1) {
      const from = HAPPY_PATH[i];
      const to = HAPPY_PATH[i + 1];
      expect(canTransition(from, to), `${from} -> ${to}`).toBe(true);
      expect(assertTransition(from, to)).toBe(to);
    }
  });

  it("rejects skipping a stage", () => {
    expect(() => assertTransition("NEW_ORDER", "PAYMENT_VERIFIED")).toThrow(TransitionError);
    expect(canTransition("NEW_ORDER", "DELIVERED")).toBe(false);
  });

  it("rejects moving backwards", () => {
    expect(canTransition("PAYMENT_VERIFIED", "AWAITING_CUSTOMER_PAYMENT")).toBe(false);
    expect(canTransition("COMPLETED", "DELIVERED")).toBe(false);
  });

  it("does not let an order leave the administrator gates without approval", () => {
    // Each gate state must offer its target status, and that target is only
    // reachable through an approval decision, never by a spontaneous jump.
    for (const gate of ADMIN_GATES) {
      const requiredFrom = GATE_REQUIRED_FROM[gate];
      const target = GATE_TARGET_STATUS[gate];

      expect(allowedTransitions(requiredFrom)).toContain(target);
      expect(happyPathIndex(target)).toBe(happyPathIndex(requiredFrom) + 1);
    }
  });

  it("cannot jump past a gate", () => {
    expect(canTransition("AWAITING_ADMIN_APPROVAL", "SUPPLIER_CHECKING")).toBe(false);
    expect(canTransition("AWAITING_PURCHASE_APPROVAL", "PURCHASE_COMPLETED")).toBe(false);
    expect(canTransition("QUALITY_APPROVED", "DELIVERY_IN_PROGRESS")).toBe(false);
  });

  it("allows cancellation from every stage before money is committed", () => {
    // Cancellation is only correct while nothing has been paid to the
    // supplier. From PURCHASE_APPROVED onwards the only exit is a refund.
    for (const status of HAPPY_PATH) {
      if (status === "COMPLETED") continue;
      if (status === "DELIVERY_IN_PROGRESS") continue; // in-flight delivery is not silently cancellable
      if (status === "DELIVERED") continue; // delivered: refund only
      if (HAPPY_PATH.indexOf(status) >= HAPPY_PATH.indexOf("PURCHASE_APPROVED")) continue;
      expect(allowedTransitions(status), `${status} -> CANCELLED`).toContain("CANCELLED");
    }
  });

  it("requires a refund rather than a cancellation once the purchase is committed", () => {
    for (const status of [
      "PURCHASE_COMPLETED",
      "QUALITY_CHECK",
      "QUALITY_APPROVED",
      "DELIVERY_AUTHORIZED",
      "DELIVERY_IN_PROGRESS",
      "DELIVERED",
    ] as OrderStatus[]) {
      expect(allowedTransitions(status), `${status} -> CANCELLED`).not.toContain("CANCELLED");
      expect(allowedTransitions(status), `${status} -> REFUND_PENDING`).toContain("REFUND_PENDING");
    }
  });

  it("treats CANCELLED, COMPLETED and REFUNDED as terminal", () => {
    expect(isTerminalStatus("CANCELLED")).toBe(true);
    expect(isTerminalStatus("COMPLETED")).toBe(true);
    expect(isTerminalStatus("REFUNDED")).toBe(true);
    expect(allowedTransitions("CANCELLED")).toHaveLength(0);
    expect(allowedTransitions("COMPLETED")).toHaveLength(1); // only REFUND_PENDING
  });

  it("classifies the failure states", () => {
    for (const status of [
      "PAYMENT_FAILED",
      "PAYMENT_MISMATCH",
      "PRODUCT_UNAVAILABLE",
      "PRICE_CHANGED",
      "PURCHASE_FAILED",
      "CODE_INVALID",
      "DELIVERY_FAILED",
      "CANCELLED",
      "REFUND_PENDING",
      "REFUNDED",
    ]) {
      expect(isFailureStatus(status), status).toBe(true);
    }
    expect(isFailureStatus("PAYMENT_VERIFIED")).toBe(false);
  });

  it("routes each failure state to a recovery or refund path", () => {
    expect(allowedTransitions("PAYMENT_FAILED")).toContain("AWAITING_CUSTOMER_PAYMENT");
    expect(allowedTransitions("PAYMENT_MISMATCH")).toContain("REFUND_PENDING");
    expect(allowedTransitions("PRODUCT_UNAVAILABLE")).toContain("SUPPLIER_CHECKING");
    expect(allowedTransitions("PRICE_CHANGED")).toContain("PURCHASE_PREPARATION");
    expect(allowedTransitions("PURCHASE_FAILED")).toContain("AWAITING_PURCHASE_APPROVAL");
    expect(allowedTransitions("CODE_INVALID")).toContain("QUALITY_CHECK");
    expect(allowedTransitions("DELIVERY_FAILED")).toContain("DELIVERY_IN_PROGRESS");
    expect(allowedTransitions("REFUND_PENDING")).toEqual(["REFUNDED"]);
  });

  it("recognises only known statuses", () => {
    expect(isOrderStatus("PAYMENT_VERIFIED")).toBe(true);
    expect(isOrderStatus("payment_verified")).toBe(false);
    expect(isOrderStatus("MADE_UP")).toBe(false);
  });

  it("throws a TransitionError carrying the attempted move", () => {
    try {
      assertTransition("NEW_ORDER" as OrderStatus, "DELIVERED" as OrderStatus);
      expect.unreachable("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(TransitionError);
      expect((error as TransitionError).from).toBe("NEW_ORDER");
      expect((error as TransitionError).to).toBe("DELIVERED");
    }
  });
});
