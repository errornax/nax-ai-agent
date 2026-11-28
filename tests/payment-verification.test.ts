import { describe, it, expect } from "vitest";
import {
  assertPaymentVerifiable,
  PaymentVerificationError,
  isPaymentProvider,
} from "@/lib/workflow/payment-verification";

const validBase = {
  status: "verified" as const,
  provider: "urpay",
  amount: 199.0,
  currency: "SAR",
};

describe("payment verification", () => {
  it("accepts a real gateway reference with an API verification method", () => {
    const method = assertPaymentVerifiable({
      ...validBase,
      gatewayReference: "TXN-8812345",
      verificationMethod: "gateway_api_callback",
    });
    expect(method).toBe("gateway_api_callback");
  });

  it("accepts Al Rajhi as a provider", () => {
    expect(
      assertPaymentVerifiable({
        ...validBase,
        provider: "al_rajhi",
        gatewayReference: "AR-5521",
        verificationMethod: "gateway_api_query",
      }),
    ).toBe("gateway_api_query");
  });

  it("rejects a screenshot as proof of payment", () => {
    expect(() =>
      assertPaymentVerifiable({
        ...validBase,
        gatewayReference: "TXN-8812345",
        verificationMethod: "screenshot",
      }),
    ).toThrow(PaymentVerificationError);
  });

  it("rejects verification without a gateway reference", () => {
    expect(() =>
      assertPaymentVerifiable({
        ...validBase,
        gatewayReference: "",
        verificationMethod: "gateway_api_callback",
      }),
    ).toThrow(/gateway reference/i);
  });

  it("rejects an unsupported provider", () => {
    expect(() =>
      assertPaymentVerifiable({
        ...validBase,
        provider: "western_union",
        gatewayReference: "TXN-1",
        verificationMethod: "gateway_api_callback",
      }),
    ).toThrow(/Unsupported payment provider/i);
  });

  it("rejects an amount that does not match the order total", () => {
    expect(() =>
      assertPaymentVerifiable({
        ...validBase,
        gatewayReference: "TXN-1",
        verificationMethod: "gateway_api_callback",
        expectedAmount: 250,
      }),
    ).toThrow(/does not match/i);
  });

  it("rejects a zero or negative amount", () => {
    expect(() =>
      assertPaymentVerifiable({
        ...validBase,
        amount: 0,
        gatewayReference: "TXN-1",
        verificationMethod: "gateway_api_callback",
      }),
    ).toThrow(/greater than zero/i);
  });

  it("recognises the supported providers", () => {
    expect(isPaymentProvider("urpay")).toBe(true);
    expect(isPaymentProvider("al_rajhi")).toBe(true);
    expect(isPaymentProvider("paypal")).toBe(false);
  });
});
