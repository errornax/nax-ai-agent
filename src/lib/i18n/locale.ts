/**
 * Locale selection shared by server and client code.
 *
 * The preference lives in `nexus_locale`. It is readable so the server can
 * set `lang` and `dir` on the first response, and so the language control
 * can update it. It is not the session cookie and not the CSRF cookie.
 */

import { readCookieValue } from "@/modules/auth/double-submit";
import {
  catalogues,
  LOCALE_DIRECTION,
  type Locale,
  type TranslationKey,
} from "./translations";

export const DEFAULT_LOCALE: Locale = "ar";

/** Readable preference cookie. Never mark this cookie HttpOnly. */
export const LOCALE_COOKIE_NAME = "nexus_locale";

/** One year. A language choice should outlive a session. */
export const LOCALE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

const LOCAL_STORAGE_KEY = "nexus.locale";

export function localeStorageKey(): string {
  return LOCAL_STORAGE_KEY;
}

export function parseLocale(value: string | null | undefined): Locale {
  if (value === "en" || value === "ar") return value;
  return DEFAULT_LOCALE;
}

/** The cookie value when it is a known locale, otherwise null. */
export function readLocaleCookie(cookieHeader: string): Locale | null {
  const value = readCookieValue(cookieHeader, LOCALE_COOKIE_NAME);
  if (value === "en" || value === "ar") return value;
  return null;
}

export function documentLocale(cookieValue: string | null | undefined): {
  lang: Locale;
  dir: "ltr" | "rtl";
} {
  const lang = parseLocale(cookieValue);
  return { lang, dir: LOCALE_DIRECTION[lang] };
}

/**
 * Translate a catalogue key.
 *
 * Safe to call from a server component or a client component. A missing
 * entry falls back to English, then to the key itself.
 */
export type TranslationValues = Record<string, string | number>;

export function translate(
  locale: Locale,
  key: TranslationKey,
  values?: TranslationValues,
): string {
  let text = catalogues[locale][key] ?? catalogues.en[key] ?? key;
  if (!values) return text;
  for (const [name, value] of Object.entries(values)) {
    text = text.replaceAll(`{${name}}`, String(value));
  }
  return text;
}

/**
 * Set-Cookie payload for the language preference.
 *
 * `Secure` is only added for https. The cookie is not HttpOnly, so script
 * can update it when the visitor switches language.
 */
export function serializeLocaleCookie(locale: Locale, secure: boolean): string {
  const parts = [
    `${LOCALE_COOKIE_NAME}=${locale}`,
    "Path=/",
    `Max-Age=${LOCALE_MAX_AGE_SECONDS}`,
    "SameSite=Lax",
  ];

  if (secure) parts.push("Secure");
  return parts.join("; ");
}
