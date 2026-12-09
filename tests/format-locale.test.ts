/**
 * Date, number, currency, and API-error display formatting.
 *
 * Amounts use Western digits in both languages. The API string itself is
 * not rewritten; only the text shown in the interface changes.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { knownApiErrors, localizeApiError } from "@/lib/i18n/api-errors";
import { formatDate, formatDateTime, formatMoney, formatNumber, formatTime } from "@/lib/i18n/format";
import { translate } from "@/lib/i18n/locale";

const INSTANT = new Date("2026-11-28T15:05:00Z");
const ZONE = "UTC";
const ARABIC_DIGITS = /[٠-٩]/;

describe("locale formatting", () => {
  it("formats SAR with Western digits in Arabic", () => {
    const formatted = formatMoney("ar", 1234.5, "SAR");

    expect(formatted).toContain("SAR");
    expect(formatted).toContain("1,234.50");
    expect(formatted).not.toMatch(ARABIC_DIGITS);
  });

  it("formats SAR with Western digits in English", () => {
    const formatted = formatMoney("en", 1234.5);

    expect(formatted).toContain("SAR");
    expect(formatted).toContain("1,234.50");
    expect(formatted).not.toMatch(ARABIC_DIGITS);
    expect(formatted).not.toBe(formatMoney("ar", 1234.5));
  });

  it("uses an Arabic month name and Western digits for dates", () => {
    const formatted = formatDateTime("ar", INSTANT, ZONE);

    expect(formatted).toContain("نوفمبر");
    expect(formatted).toContain("2026");
    expect(formatted).toContain("28");
    expect(formatted).not.toMatch(ARABIC_DIGITS);
    expect(formatDate("ar", INSTANT, ZONE)).toBe("28 نوفمبر 2026");
    expect(formatTime("ar", INSTANT, ZONE)).toContain("م");
  });

  it("keeps English date and time wording when English is selected", () => {
    const formatted = formatDateTime("en", INSTANT, ZONE);

    expect(formatted).toContain("Nov");
    expect(formatted).toContain("2026");
    expect(formatted).toContain("PM");
    expect(formatted).not.toContain("نوفمبر");
    expect(formatNumber("en", 1234567)).toBe("1,234,567");
    expect(formatNumber("ar", 1234567)).toBe("1,234,567");
  });

  it("returns an empty string for a value that cannot be formatted", () => {
    expect(formatMoney("ar", Number.NaN)).toBe("");
    expect(formatDateTime("en", "not-a-date")).toBe("");
  });
});

describe("API error display", () => {
  it("shows Arabic for a known API sentence and leaves the original sentence intact", () => {
    const apiSentence = "Invalid email or password.";
    const shown = localizeApiError("ar", apiSentence);

    expect(shown).toBe("البريد الإلكتروني أو كلمة المرور غير صحيحة.");
    expect(apiSentence).toBe("Invalid email or password.");
    expect(shown).not.toBe(apiSentence);
  });

  it("shows the same English sentence the API returns when English is selected", () => {
    for (const sentence of knownApiErrors()) {
      expect(localizeApiError("en", sentence)).toBe(sentence);
    }
  });

  it("leaves an unknown message unchanged", () => {
    const unknown = "A supplier gateway detail that is not in the catalogue.";
    expect(localizeApiError("ar", unknown)).toBe(unknown);
    expect(localizeApiError("en", unknown)).toBe(unknown);
    expect(localizeApiError("ar", null)).toBeNull();
  });

  it("does not replace the English string inside the login route", () => {
    const source = readFileSync("src/app/api/auth/login/route.ts", "utf8");
    expect(source).toContain(
      '{ error: "Invalid request token. Please reload the page and try again." }',
    );
    expect(translate("en", "error.api.invalidTokenReload")).toBe(
      "Invalid request token. Please reload the page and try again.",
    );
    expect(translate("ar", "error.api.invalidTokenReload")).not.toBe(
      translate("en", "error.api.invalidTokenReload"),
    );
  });
});
