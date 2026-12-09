/**
 * Locale infrastructure.
 *
 * Arabic is the default. English remains available. The preference cookie
 * is separate from the session and CSRF cookies.
 */

import { describe, expect, it } from "vitest";
import { CSRF_COOKIE_NAME, LOGIN_CSRF_COOKIE_NAME, SESSION_COOKIE_NAME } from "@/modules/auth/cookie-names";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE_NAME,
  documentLocale,
  parseLocale,
  readLocaleCookie,
  serializeLocaleCookie,
  translate,
} from "@/lib/i18n/locale";
import { LOCALE_DIRECTION, type TranslationKey } from "@/lib/i18n/translations";
import type { useI18n } from "@/components/providers/I18nProvider";

type I18nValue = ReturnType<typeof useI18n>;

type OfficeCanConsumeUseI18n = I18nValue extends {
  locale: "en" | "ar";
  direction: "ltr" | "rtl";
  setLocale: (locale: "en" | "ar") => void;
  t: (key: TranslationKey) => string;
}
  ? true
  : false;

const officeCanConsumeUseI18n: OfficeCanConsumeUseI18n = true;

describe("locale infrastructure", () => {
  it("defaults to Arabic and right to left", () => {
    expect(DEFAULT_LOCALE).toBe("ar");
    expect(documentLocale(undefined)).toEqual({ lang: "ar", dir: "rtl" });
    expect(documentLocale(null)).toEqual({ lang: "ar", dir: "rtl" });
    expect(documentLocale("")).toEqual({ lang: "ar", dir: "rtl" });
    expect(LOCALE_DIRECTION.ar).toBe("rtl");
  });

  it("keeps English as a left-to-right locale", () => {
    expect(parseLocale("en")).toBe("en");
    expect(documentLocale("en")).toEqual({ lang: "en", dir: "ltr" });
    expect(LOCALE_DIRECTION.en).toBe("ltr");
  });

  it("rejects an unknown locale instead of trusting it", () => {
    expect(parseLocale("fr")).toBe("ar");
    expect(parseLocale("en ")).toBe("ar");
    expect(documentLocale("javascript:alert(1)")).toEqual({ lang: "ar", dir: "rtl" });
  });

  it("translates from the shared catalogue on either side of the server boundary", () => {
    expect(translate("ar", "nav.overview")).toBe("نظرة عامة");
    expect(translate("en", "nav.overview")).toBe("Overview");
    expect(translate("ar", "header.language")).toBe("اللغة");
    expect(translate("en", "header.language")).toBe("Language");
    expect(translate("ar", "store.nav.home")).toBe("الرئيسية");
    expect(translate("en", "store.nav.home")).toBe("Home");
    expect(translate("ar", "auth.title")).toBe("دخول المسؤول");
    expect(translate("ar", "orderStatus.PAYMENT_VERIFIED")).toBe("تم التحقق من الدفع");
    expect(translate("en", "error.api.invalidCredentials")).toBe("Invalid email or password.");
    expect(translate("en", "shell.approvalBody", { reference: "NX-1" })).toBe("Order NX-1");
    expect(translate("ar", "shell.approvalBody", { reference: "NX-1" })).toContain("NX-1");
  });

  it("stores the preference in a readable cookie that is not a session or CSRF cookie", () => {
    expect(LOCALE_COOKIE_NAME).toBe("nexus_locale");
    expect(LOCALE_COOKIE_NAME).not.toBe(SESSION_COOKIE_NAME);
    expect(LOCALE_COOKIE_NAME).not.toBe(CSRF_COOKIE_NAME);
    expect(LOCALE_COOKIE_NAME).not.toBe(LOGIN_CSRF_COOKIE_NAME);

    const cookie = serializeLocaleCookie("en", false);
    expect(cookie.startsWith("nexus_locale=en")).toBe(true);
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).not.toMatch(/HttpOnly/i);
    expect(cookie).not.toMatch(/Secure/i);

    const secure = serializeLocaleCookie("ar", true);
    expect(secure).toContain("Secure");
    expect(secure).not.toMatch(/HttpOnly/i);
    expect(readLocaleCookie(cookie)).toBe("en");
    expect(readLocaleCookie(secure)).toBe("ar");
    expect(readLocaleCookie("nexus_session=secret; nexus_csrf=token")).toBeNull();
  });

  it("leaves the useI18n fields the office already reads", () => {
    expect(officeCanConsumeUseI18n).toBe(true);
  });
});
