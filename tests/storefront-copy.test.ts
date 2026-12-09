import { describe, expect, it } from "vitest";
import {
  presentCategory,
  presentProductTitle,
  presentStorefront,
} from "@/lib/i18n/storefront-copy";

const STORED = {
  slug: "nex-api-10k",
  title: "NEXUS AI — API Access Bundle (10,000 Calls)",
  shortDescription: "Ten thousand API calls with usage reporting.",
  description: "Ten thousand calls against the NEXUS AI API with rate limiting, usage reporting and email support.",
  category: "Developer Tools",
  deliveryInstructions: "Your API key and credentials are delivered by email once the order is approved.",
};

describe("storefront display copy", () => {
  it("returns the stored English catalogue in English", () => {
    expect(presentStorefront("en", STORED)).toEqual(STORED);
    expect(presentProductTitle("en", STORED.title, STORED.slug)).toBe(STORED.title);
    expect(presentCategory("en", "Software")).toBe("Software");
  });

  it("overlays Arabic for a known product and keeps the brand and API identifier", () => {
    const shown = presentStorefront("ar", STORED);
    expect(shown.title).toContain("NEXUS AI");
    expect(shown.title).toContain("API");
    expect(shown.title).not.toBe(STORED.title);
    expect(shown.category).toBe("أدوات المطوّرين");
    expect(shown.slug).toBe(STORED.slug);
    expect(STORED.title).toBe("NEXUS AI — API Access Bundle (10,000 Calls)");
  });

  it("matches an order line by the stored English title when no slug is present", () => {
    expect(presentProductTitle("ar", STORED.title)).toContain("API");
    expect(presentProductTitle("ar", "JisTai Store custom listing")).toBe("JisTai Store custom listing");
  });
});
