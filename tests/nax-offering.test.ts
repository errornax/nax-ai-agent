import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { translate } from "@/lib/i18n/locale";
import { presentProductTitle } from "@/lib/i18n/storefront-copy";
import {
  CLAUDE_CODE_CHECKOUT_AVAILABLE,
  CLAUDE_CODE_PRODUCT_NAME,
  NAX_BRAND,
  claudeCodeHero,
  claudeCodeModelDisclaimer,
  claudeCodeModels,
  claudeCodePlans,
  manualReviewDraft,
  manualReviewHref,
  planById,
  planCheckoutHref,
} from "@/lib/storefront/nax-offering";

const CATALOGUE_TITLES = [
  "NEXUS AI — Productivity Suite (1 Year)",
  "NEXUS AI — Team Workspace (5 Seats)",
  "NEXUS AI — API Access Bundle (10,000 Calls)",
  "NEXUS AI — Analytics Add-on (Annual)",
];

describe("NAX public brand", () => {
  it("uses NAX on the storefront and the official internal company name", () => {
    expect(NAX_BRAND).toBe("NAX");
    expect(translate("en", "store.brand")).toBe("NAX");
    expect(translate("ar", "store.brand")).toBe("NAX");
    expect(translate("en", "meta.storeTitle")).toBe("NAX");
    expect(translate("ar", "meta.storeTitle")).toBe("NAX");
    expect(translate("en", "store.copyright", { year: 2026 })).toContain("NAX");
    expect(translate("en", "app.name")).toBe("NAX AI AGENT COMPANY");
    expect(translate("ar", "app.name")).toBe("شركة NAX لوكلاء الذكاء الاصطناعي");
    expect(translate("en", "app.shortName")).toBe("NAX");
    expect(translate("ar", "app.shortName")).toBe("NAX");
    expect(translate("en", "app.tagline")).toBe("An AI agent company, under human supervision.");
    expect(translate("ar", "app.tagline")).toBe("شركة وكلاء ذكاء اصطناعي، بإشراف بشري.");
    expect(translate("en", "auth.subtitle")).toBe("NAX AI AGENT COMPANY operations console");
    expect(translate("ar", "auth.subtitle")).toBe("وحدة عمليات شركة NAX لوكلاء الذكاء الاصطناعي");
    expect(translate("en", "meta.appTitle")).toBe("NAX AI AGENT COMPANY");
    expect(translate("ar", "meta.appTitle")).toBe("شركة NAX لوكلاء الذكاء الاصطناعي");
    expect(translate("en", "meta.brand")).toBe("NAX");
    expect(translate("ar", "meta.brand")).toBe("NAX");
  });
});

describe("Claude Code API Access offering", () => {
  it("keeps the supplied Arabic hero copy", () => {
    expect(claudeCodeHero.headline.ar).toBe(
      "هل تريد تطوير مشاريعك وبرمجة تطبيقات ومواقع باحترافية بمساعدة نماذج Claude المتقدمة؟",
    );
    expect(claudeCodeHero.description.ar).toBe(
      "نوفر لك API متوافقاً مع Claude Code، مع باقات متعددة تناسب المطورين والمبرمجين والمستخدمين المحترفين.",
    );
    expect(CLAUDE_CODE_PRODUCT_NAME).toBe("Claude Code API Access");
  });

  it("publishes the four supplied plans from one price list", () => {
    expect(claudeCodePlans.map((plan) => [plan.id, plan.priceSar, plan.durationDays, plan.concurrentSessions])).toEqual([
      ["daily", 25, 1, 1],
      ["monthly-basic", 139, 30, 1],
      ["monthly-advanced", 199, 30, 2],
      ["monthly-professional", 269, 30, 3],
    ]);
    for (const plan of claudeCodePlans) {
      expect(plan.name.ar.length).toBeGreaterThan(0);
      expect(plan.name.en.length).toBeGreaterThan(0);
      expect(plan.description.ar.length).toBeGreaterThan(0);
      expect(plan.description.en.length).toBeGreaterThan(0);
      expect(plan).not.toHaveProperty("discount");
      expect(plan).not.toHaveProperty("compareAt");
    }
  });

  it("lists the supplied model names with a supplier-confirmation disclaimer", () => {
    expect(claudeCodeModels).toEqual([
      "Claude Opus 5.5",
      "Claude Sonnet 5.5",
      "Claude Haiku 5.5",
      "Fable 5.2",
    ]);
    expect(claudeCodeModelDisclaimer.en.toLowerCase()).toContain("supplier confirmation");
    expect(claudeCodeModelDisclaimer.ar).toContain("تأكيد المورّد");
    expect(claudeCodeModelDisclaimer.en.toLowerCase()).not.toContain("officially available");
    expect(claudeCodeModelDisclaimer.ar).not.toContain("متاحة رسمياً");
  });

  it("opens buy-now checkout for a known plan and keeps the support draft for unknown plans", () => {
    expect(CLAUDE_CODE_CHECKOUT_AVAILABLE).toBe(true);
    expect(planCheckoutHref("daily")).toBe("/storefront/checkout?plan=daily");
    expect(manualReviewHref("daily")).toBe("/storefront/contact?product=claude-code-api-access&plan=daily");
    expect(manualReviewDraft("en", "monthly-professional")).toContain("269");
    expect(manualReviewDraft("ar", "daily")).toContain("باقة اليوم الواحد");
    expect(manualReviewDraft("en", "missing")).toBeNull();
    expect(manualReviewDraft("ar", undefined)).toBeNull();
    expect(planById("monthly-basic")?.priceSar).toBe(139);
  });

  it("keeps plan prices out of the homepage component", () => {
    const source = readFileSync(resolve("src/components/storefront/NaxHome.tsx"), "utf8");
    expect(source).toContain("claudeCodePlans");
    expect(source).toContain("formatMoney");
    expect(source).not.toMatch(/\b(25|139|199|269)\b/);
  });
});

describe("existing catalogue display", () => {
  it("still presents the four stored product titles", () => {
    for (const title of CATALOGUE_TITLES) {
      expect(presentProductTitle("en", title)).toBe(title);
      expect(presentProductTitle("ar", title)).toContain("NEXUS AI");
    }
  });
});
