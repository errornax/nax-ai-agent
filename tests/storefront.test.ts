import { describe, it, expect } from "vitest";
import { z } from "zod";
import { CheckoutSchema } from "@/modules/storefront/checkout";
import { assertValidQuantity, CartError, MAX_ITEM_QUANTITY } from "@/modules/storefront/cart";

describe("storefront product privacy", () => {
  it("the public product shape carries no supplier cost field", async () => {
    const { PUBLIC_PRODUCT_SELECT } = await import("@/modules/storefront/catalog");

    // The public select list must not contain any cost-bearing column.
    expect(Object.keys(PUBLIC_PRODUCT_SELECT)).not.toContain("unitPrice");
    expect(Object.keys(PUBLIC_PRODUCT_SELECT)).not.toContain("supplierCost");
    expect(Object.keys(PUBLIC_PRODUCT_SELECT)).not.toContain("cost");

    // It must contain the customer-facing price instead.
    expect(PUBLIC_PRODUCT_SELECT).toHaveProperty("sellingPrice");
  });
});

describe("cart quantity validation", () => {
  it("accepts valid whole quantities", () => {
    expect(assertValidQuantity(1)).toBe(1);
    expect(assertValidQuantity(20)).toBe(20);
  });

  it("rejects zero and negative quantities", () => {
    expect(() => assertValidQuantity(0)).toThrow(CartError);
    expect(() => assertValidQuantity(-1)).toThrow(/at least 1/i);
  });

  it("rejects fractional quantities", () => {
    expect(() => assertValidQuantity(1.5)).toThrow(/whole number/i);
    expect(() => assertValidQuantity(0.5)).toThrow(CartError);
  });

  it("rejects quantities above the maximum", () => {
    expect(() => assertValidQuantity(MAX_ITEM_QUANTITY + 1)).toThrow(/at most/i);
  });

  it("rejects NaN and Infinity", () => {
    expect(() => assertValidQuantity(Number.NaN)).toThrow(CartError);
    expect(() => assertValidQuantity(Number.POSITIVE_INFINITY)).toThrow(CartError);
  });
});

describe("checkout validation", () => {
  const valid = {
    name: "A Customer",
    email: "customer@example.com",
    paymentMethodId: "test-account-id",
    otp: "123456",
  };

  it("accepts a valid checkout", () => {
    const result = CheckoutSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it("rejects a missing name", () => {
    const result = CheckoutSchema.safeParse({ ...valid, name: "" });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid email", () => {
    const result = CheckoutSchema.safeParse({ ...valid, email: "not-an-email" });
    expect(result.success).toBe(false);
  });

  it("rejects an empty payment method id", () => {
    const result = CheckoutSchema.safeParse({ ...valid, paymentMethodId: "" });
    expect(result.success).toBe(false);
  });
});
