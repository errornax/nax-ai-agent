import { describe, expect, it } from "vitest";
import {
  addMoney,
  changePercent,
  marginPercent,
  moneyDiffersByMoreThan,
  moneyForDisplay,
  moneyString,
  mulMoney,
  priceMovedMaterially,
  subMoney,
  sumMoney,
} from "@/lib/money";
import { calculatePurchaseSummary } from "@/lib/services/procurement-service";
import { comparePrice } from "@/lib/services/supplier-service";
import { detectMismatch } from "@/lib/workflow/reconciliation";

describe("decimal money", () => {
  it("adds and multiplies in halalas", () => {
    expect(mulMoney("10.10", 3)).toBe("30.30");
    expect(addMoney("0.10", "0.20")).toBe("0.30");
    expect(sumMoney(["800.00", "0.00"])).toBe("800.00");
    expect(subMoney("450.00", "300.00")).toBe("150.00");
  });

  it("keeps the previous two-decimal margin rounding", () => {
    expect(marginPercent("150.00", "450.00")).toBe("33.3300");
    expect(marginPercent("-100.00", "400.00")).toBe("-25.0000");
    expect(marginPercent("1.00", "0.00")).toBe("0.0000");
  });

  it("quantizes a price movement to four decimal places", () => {
    expect(changePercent("500.00", "600.00")).toBe("20.0000");
    expect(priceMovedMaterially("500.00", "500.25")).toBe(false);
    expect(priceMovedMaterially("500.00", "500.51")).toBe(true);
  });

  it("serialises a decimal-like amount as text", () => {
    const decimal = { toFixed: (digits?: number) => (digits === 2 ? "10.50" : "10.5000") };
    const payload = { amount: moneyString(decimal) };
    expect(JSON.stringify(payload)).toBe('{"amount":"10.50"}');
    expect(JSON.stringify(decimal)).toBe("{}");
  });

  it("preserves the reconciliation and verification tolerances", () => {
    expect(moneyDiffersByMoreThan("500.005", "500", "0.01")).toBe(false);
    expect(moneyDiffersByMoreThan("500.005", "500", "0.001")).toBe(true);
    expect(detectMismatch(400, 500)).toEqual({
      mismatch: true,
      delta: "-100.00",
      percent: "-20.0000",
    });
    expect(detectMismatch(500.005, 500).mismatch).toBe(false);
  });

  it("matches the purchase and price-review figures", () => {
    expect(
      calculatePurchaseSummary({
        quantity: 3,
        unitCost: 100,
        revenueAmount: 450,
        currency: "SAR",
      }),
    ).toMatchObject({
      totalCost: "300.00",
      expectedProfit: "150.00",
      marginPercent: "33.3300",
    });

    const review = comparePrice(500, 600, 700);
    expect(review.requiresReview).toBe(true);
    expect(review.previousMargin).toBe("200.00");
    expect(review.currentMargin).toBe("100.00");
    expect(review.changePercent).toBe("20.0000");
  });

  it("formats a quantized amount for display without using it as a stored sum", () => {
    expect(moneyString(1234.5)).toBe("1234.50");
    expect(moneyForDisplay("1234.50")).toBe(1234.5);
    expect(moneyForDisplay(Number.NaN)).toBeNaN();
  });
});
