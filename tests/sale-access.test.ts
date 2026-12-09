import { beforeEach, describe, expect, it, vi } from "vitest";
import { ROLE_PERMISSIONS } from "@/modules/auth/permissions";
import {
  customerAccessGranted,
  customerMaySeeActivation,
  roleMaySeeActivationCode,
} from "@/lib/workflow/sale-access";
import { assessProfit, orderRevenueClass, recordedCostForUnits } from "@/lib/workflow/realized-revenue";

const owns = vi.hoisted(() => vi.fn());
const submit = vi.hoisted(() => vi.fn());
const csrf = vi.hoisted(() => vi.fn(() => true));

vi.mock("@/modules/auth/csrf", () => ({
  validateCsrfPair: csrf,
  readCsrfCookie: () => "cookie-token",
}));

vi.mock("@/lib/services/payment-service", () => ({
  assertCustomerOwnsOrder: owns,
  submitTransferReport: submit,
  attachReceipt: vi.fn(),
  MAX_RECEIPT_BYTES: 5_000_000,
}));

const { POST } = await import("@/app/api/storefront/payments/route");

const STORED = "NX-ACCESS-1";

function jsonReport(body: Record<string, unknown>): Request {
  return new Request("http://localhost/api/storefront/payments", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-nexus-csrf": "cookie-token",
    },
    body: JSON.stringify(body),
  });
}

describe("subscription access and realized revenue", () => {
  beforeEach(() => {
    csrf.mockReset();
    csrf.mockReturnValue(true);
    owns.mockReset();
    submit.mockReset();
    submit.mockResolvedValue({ paymentId: "pay-1" });
  });

  it("treats the order number alone, a wrong code, and the right code differently", () => {
    expect(customerAccessGranted(STORED, null)).toBe(false);
    expect(customerAccessGranted(STORED, "")).toBe(false);
    expect(customerAccessGranted(STORED, "WRONG-CODE")).toBe(false);
    expect(customerAccessGranted(STORED, STORED)).toBe(true);
    expect(customerAccessGranted(STORED, "nx-access-1")).toBe(true);
  });

  it("hides the activation code from READ_ONLY and from the customer before delivery", () => {
    expect(roleMaySeeActivationCode(ROLE_PERMISSIONS.READ_ONLY)).toBe(false);
    expect(roleMaySeeActivationCode(ROLE_PERMISSIONS.FINANCE)).toBe(false);
    expect(roleMaySeeActivationCode(ROLE_PERMISSIONS.PURCHASING)).toBe(false);
    expect(roleMaySeeActivationCode(ROLE_PERMISSIONS.QUALITY_CONTROL)).toBe(false);
    expect(roleMaySeeActivationCode(ROLE_PERMISSIONS.OPERATIONS_MANAGER)).toBe(true);
    expect(roleMaySeeActivationCode(ROLE_PERMISSIONS.DELIVERY)).toBe(true);
    expect(roleMaySeeActivationCode(ROLE_PERMISSIONS.SUPER_ADMIN)).toBe(true);

    expect(customerMaySeeActivation({ accessGranted: true, handoffStatus: null })).toBe(false);
    expect(customerMaySeeActivation({ accessGranted: true, handoffStatus: "draft" })).toBe(false);
    expect(customerMaySeeActivation({ accessGranted: true, handoffStatus: "ready" })).toBe(false);
    expect(customerMaySeeActivation({ accessGranted: false, handoffStatus: "delivered" })).toBe(false);
    expect(customerMaySeeActivation({ accessGranted: true, handoffStatus: "delivered" })).toBe(true);
  });

  it("keeps unpaid, cancelled and rejected orders out of realized revenue", () => {
    expect(
      orderRevenueClass({ orderStatus: "AWAITING_CUSTOMER_PAYMENT", paymentStatus: "UNPAID" }),
    ).toBe("pending");
    expect(
      orderRevenueClass({ orderStatus: "TRANSFER_REPORTED", paymentStatus: "RECEIPT_UPLOADED" }),
    ).toBe("pending");
    expect(orderRevenueClass({ orderStatus: "CANCELLED", paymentStatus: "ADMIN_APPROVED" })).toBe(
      "excluded",
    );
    expect(orderRevenueClass({ orderStatus: "PAYMENT_APPROVED", paymentStatus: "REJECTED" })).toBe(
      "excluded",
    );
    expect(
      orderRevenueClass({ orderStatus: "PAYMENT_APPROVED", paymentStatus: "ADMIN_APPROVED" }),
    ).toBe("realized");
    expect(orderRevenueClass({ orderStatus: "DELIVERED", paymentStatus: "PAYMENT_VERIFIED" })).toBe(
      "realized",
    );
    expect(
      orderRevenueClass({ orderStatus: "AWAITING_ADMIN_APPROVAL", paymentStatus: "PAYMENT_VERIFIED" }),
    ).toBe("pending");
  });

  it("does not turn an unrecorded supplier cost into a full-price profit", () => {
    const unknown = assessProfit({
      realizedRevenue: "25.00",
      pendingAmount: "139.00",
      recordedCost: recordedCostForUnits([], 1),
    });
    expect(recordedCostForUnits([], 1)).toBeNull();
    expect(unknown.costStatus).toBe("NOT_RECORDED");
    expect(unknown.cost).toBeNull();
    expect(unknown.profit).toBeNull();
    expect(unknown.marginPercent).toBeNull();
    expect(unknown.realizedRevenue).toBe("25.00");
    expect(unknown.pendingAmount).toBe("139.00");
    expect(unknown.profit).not.toBe("25.00");
    expect(unknown.profit).not.toBe("0.00");

    const recorded = assessProfit({
      realizedRevenue: "100.00",
      pendingAmount: "0.00",
      recordedCost: recordedCostForUnits([{ amount: "40.00", quantity: 1 }], 1),
    });
    expect(recorded.costStatus).toBe("RECORDED");
    expect(recorded.cost).toBe("40.00");
    expect(recorded.profit).toBe("60.00");
  });

  it("refuses a transfer report that has no access code", async () => {
    const response = await POST(
      jsonReport({
        orderId: "ord-1",
        provider: "bank_transfer",
        amount: 25,
        transferReference: "REF-1",
      }),
    );
    expect(response.status).toBe(400);
    expect(owns).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it("refuses a transfer report when the access code does not match", async () => {
    owns.mockRejectedValue(new Error("That order could not be confirmed."));
    const response = await POST(
      jsonReport({
        orderId: "ord-1",
        accessCode: "WRONG-CODE",
        provider: "bank_transfer",
        amount: 25,
        transferReference: "REF-1",
      }),
    );
    expect(response.status).toBe(403);
    expect(owns).toHaveBeenCalledWith("ord-1", "WRONG-CODE");
    expect(submit).not.toHaveBeenCalled();
  });

  it("accepts a transfer report only after the access code matches", async () => {
    owns.mockResolvedValue(undefined);
    const response = await POST(
      jsonReport({
        orderId: "ord-1",
        accessCode: STORED,
        provider: "bank_transfer",
        amount: 25,
        transferReference: "REF-1",
      }),
    );
    expect(response.status).toBe(200);
    expect(owns).toHaveBeenCalledWith("ord-1", STORED);
    expect(submit).toHaveBeenCalledOnce();
  });

  it("requires the access code for a transfer report that has no receipt file", async () => {
    const form = new FormData();
    form.set("orderId", "ord-1");
    form.set("provider", "bank_transfer");
    form.set("amount", "25");
    form.set("transferReference", "REF-1");
    const response = await POST(
      new Request("http://localhost/api/storefront/payments", {
        method: "POST",
        headers: { "x-nexus-csrf": "cookie-token" },
        body: form,
      }),
    );
    expect(response.status).toBe(403);
    expect(owns).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });
});
