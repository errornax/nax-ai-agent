import { describe, it, expect } from "vitest";
import {
  assertApprovalDecidable,
  decideApproval,
  hasApproval,
  ApprovalError,
  STAGE_TARGET_STATUS,
  STAGE_REQUIRED_FROM,
  APPROVAL_STAGES,
  targetStatusFor,
  requiredFromFor,
} from "@/lib/workflow/approvals";

describe("approval gates", () => {
  it("requires an explicit authorising administrator", () => {
    expect(() => assertApprovalDecidable("payment_approval", null)).toThrow(ApprovalError);
    expect(() => assertApprovalDecidable("payment_approval", "")).toThrow(ApprovalError);
    expect(() => assertApprovalDecidable("payment_approval", "admin-1")).not.toThrow();
  });

  it("rejects an unknown stage", () => {
    expect(() => assertApprovalDecidable("whatever" as never, "admin-1")).toThrow(ApprovalError);
  });

  it("records the actor and trims the note", () => {
    const decision = decideApproval("purchase_approval", "approved", "admin-1", "  ok  ");
    expect(decision).toEqual({
      stage: "purchase_approval",
      status: "approved",
      actorId: "admin-1",
      note: "ok",
    });
  });

  it("stores a null note when none is given", () => {
    const decision = decideApproval("payment_approval", "approved", "admin-1");
    expect(decision.note).toBeNull();
  });

  it("treats only attributed approvals as satisfying a gate", () => {
    const approvals = [
      { stage: "payment_approval", status: "approved", actorId: "admin-1" },
    ];
    expect(hasApproval(approvals, "payment_approval")).toBe(true);
    expect(hasApproval(approvals, "purchase_approval")).toBe(false);
  });

  it("does not treat a pending or rejected approval as satisfying the gate", () => {
    expect(
      hasApproval([{ stage: "payment_approval", status: "pending", actorId: null }], "payment_approval"),
    ).toBe(false);
    expect(
      hasApproval([{ stage: "payment_approval", status: "rejected", actorId: "admin-1" }], "payment_approval"),
    ).toBe(false);
  });

  it("maps each gate to the status it unlocks", () => {
    expect(STAGE_TARGET_STATUS.payment_approval).toBe("PAYMENT_APPROVED");
    expect(STAGE_TARGET_STATUS.purchase_approval).toBe("PURCHASE_APPROVED");
    expect(STAGE_TARGET_STATUS.delivery_authorization).toBe("DELIVERY_AUTHORIZED");
    expect(targetStatusFor("payment_approval")).toBe("PAYMENT_APPROVED");
  });

  it("requires each gate to start from its own status", () => {
    expect(STAGE_REQUIRED_FROM.payment_approval).toBe("AWAITING_ADMIN_APPROVAL");
    expect(STAGE_REQUIRED_FROM.purchase_approval).toBe("AWAITING_PURCHASE_APPROVAL");
    expect(STAGE_REQUIRED_FROM.delivery_authorization).toBe("QUALITY_APPROVED");
    expect(requiredFromFor("purchase_approval")).toBe("AWAITING_PURCHASE_APPROVAL");
  });

  it("covers the three gates the workflow requires", () => {
    expect(APPROVAL_STAGES).toEqual([
      "payment_approval",
      "purchase_approval",
      "delivery_authorization",
    ]);
  });
});
