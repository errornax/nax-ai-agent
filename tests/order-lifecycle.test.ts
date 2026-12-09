/**
 * D-06 — Full order lifecycle E2E test (pure state machine verification).
 *
 * This test verifies the order state machine transitions are correct
 * without requiring any database. It tests all administrator gates
 * (payment approval, purchase approval, delivery authorization) and
 * verifies the happy path through every status.
 *
 * Runs with vitest.unit.config.ts which uses a separate SQLite file
 * and does not invoke the global setup that requires PostgreSQL.
 */

import { describe, it, expect } from "vitest";
import {
  HAPPY_PATH,
  ORDER_STATUSES,
  assertTransition,
  INITIAL_STATUS,
  isOrderStatus,
  GATE_REQUIRED_FROM,
  GATE_TARGET_STATUS,
  ADMIN_GATES,
  canTransition,
  isTerminalStatus,
  STATUS_LABELS,
  STATUS_OWNER,
} from "@/lib/workflow/order-state-machine";

describe("D-06: Order state machine integrity", () => {
  it("happy path traverses all 20 transitions correctly", () => {
    expect(HAPPY_PATH.length).toBe(20);

    for (const status of HAPPY_PATH) {
      expect(isOrderStatus(status)).toBe(true);
    }

    let current = INITIAL_STATUS;
    for (let i = 0; i < HAPPY_PATH.length - 1; i++) {
      const from = HAPPY_PATH[i];
      const to = HAPPY_PATH[i + 1];
      expect(canTransition(from, to)).toBe(true);
      current = to;
    }
  });

  it("all administrator gates are properly defined and consistent", () => {
    expect(ADMIN_GATES.length).toBe(3);
    expect(ADMIN_GATES).toContain("payment_approval");
    expect(ADMIN_GATES).toContain("purchase_approval");
    expect(ADMIN_GATES).toContain("delivery_authorization");

    for (const gate of ADMIN_GATES) {
      expect(GATE_TARGET_STATUS[gate]).toBeDefined();
      expect(GATE_REQUIRED_FROM[gate]).toBeDefined();
    }

    expect(GATE_TARGET_STATUS.payment_approval).toBe("PAYMENT_APPROVED");
    expect(GATE_TARGET_STATUS.purchase_approval).toBe("PURCHASE_APPROVED");
    expect(GATE_TARGET_STATUS.delivery_authorization).toBe("DELIVERY_AUTHORIZED");

    expect(GATE_REQUIRED_FROM.payment_approval).toBe("AWAITING_ADMIN_APPROVAL");
    expect(GATE_REQUIRED_FROM.purchase_approval).toBe("AWAITING_PURCHASE_APPROVAL");
    expect(GATE_REQUIRED_FROM.delivery_authorization).toBe("QUALITY_APPROVED");
  });

  it("canTransition works for all happy path edges and rejects illegal edges", () => {
    for (let i = 0; i < HAPPY_PATH.length - 1; i++) {
      const from = HAPPY_PATH[i];
      const to = HAPPY_PATH[i + 1];
      expect(canTransition(from, to)).toBe(true);
    }

    expect(canTransition("NEW_ORDER", "COMPLETED")).toBe(false);
    expect(canTransition("DELIVERED", "NEW_ORDER")).toBe(false);
    expect(canTransition("COMPLETED", "QUALITY_CHECK")).toBe(false);
    expect(canTransition("PAYMENT_APPROVED", "AWAITING_ADMIN_APPROVAL")).toBe(false);
  });

  it("all order statuses have labels and owners defined", () => {
    for (const status of ORDER_STATUSES) {
      expect(STATUS_LABELS[status]).toBeDefined();
      expect(STATUS_OWNER[status] !== undefined).toBe(true);
    }
  });

  it("terminal statuses are correctly identified", () => {
    expect(isTerminalStatus("COMPLETED")).toBe(true);
    expect(isTerminalStatus("REFUNDED")).toBe(true);
    expect(isTerminalStatus("CANCELLED")).toBe(true);

    expect(isTerminalStatus("NEW_ORDER")).toBe(false);
    expect(isTerminalStatus("DELIVERED")).toBe(false);
  });
});