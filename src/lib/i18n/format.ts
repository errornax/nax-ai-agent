/**
 * Display formatting for dates, numbers, and money.
 *
 * Arabic uses Saudi conventions: Gregorian calendar, Arabic month names,
 * and the Arabic time marker. Digits stay Western (0-9), including in
 * monetary amounts. English keeps an English date and the same SAR code.
 */

import { moneyForDisplay, percentForDisplay, type MoneyLike } from "@/lib/money";
import type { Locale } from "./translations";

const ARABIC_TAG = "ar-SA-u-ca-gregory-nu-latn";
const ENGLISH_TAG = "en";

export type DateInput = Date | string | number;

function intlLocale(locale: Locale): string {
  return locale === "ar" ? ARABIC_TAG : ENGLISH_TAG;
}

function asDate(value: DateInput): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dateTimeOptions(
  parts: { date?: boolean; time?: boolean },
  timeZone?: string,
): Intl.DateTimeFormatOptions {
  return {
    calendar: "gregory",
    numberingSystem: "latn",
    ...(timeZone ? { timeZone } : {}),
    ...(parts.date ? { day: "numeric", month: "long", year: "numeric" } : {}),
    ...(parts.time ? { hour: "numeric", minute: "2-digit" } : {}),
  };
}

export function formatDate(locale: Locale, value: DateInput, timeZone?: string): string {
  const date = asDate(value);
  if (!date) return "";
  return new Intl.DateTimeFormat(intlLocale(locale), dateTimeOptions({ date: true }, timeZone)).format(date);
}

export function formatTime(locale: Locale, value: DateInput, timeZone?: string): string {
  const date = asDate(value);
  if (!date) return "";
  return new Intl.DateTimeFormat(intlLocale(locale), dateTimeOptions({ time: true }, timeZone)).format(date);
}

export function formatDateTime(locale: Locale, value: DateInput, timeZone?: string): string {
  const date = asDate(value);
  if (!date) return "";
  return new Intl.DateTimeFormat(
    intlLocale(locale),
    dateTimeOptions({ date: true, time: true }, timeZone),
  ).format(date);
}

export function formatNumber(
  locale: Locale,
  amount: number,
  digits: { minimumFractionDigits?: number; maximumFractionDigits?: number } = {},
): string {
  if (!Number.isFinite(amount)) return "";
  return new Intl.NumberFormat(intlLocale(locale), {
    numberingSystem: "latn",
    minimumFractionDigits: digits.minimumFractionDigits,
    maximumFractionDigits: digits.maximumFractionDigits ?? 0,
  }).format(amount);
}

/** A percentage that is already in percent points, such as 12.5 for 12.5%. */
export function formatPercent(locale: Locale, percent: MoneyLike, fractionDigits = 1): string {
  const formatted = formatNumber(locale, percentForDisplay(percent), {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
  if (!formatted) return "";
  return locale === "ar" ? `${formatted}٪` : `${formatted}%`;
}

function isIsoCurrency(code: string): boolean {
  return /^[A-Z]{3}$/.test(code);
}

/**
 * Format an amount with its ISO currency code.
 *
 * SAR is the default. Both locales use the code "SAR" and Western digits,
 * so a riyal amount is readable in Arabic and English without a second
 * numbering system.
 */
export function formatMoney(locale: Locale, amount: MoneyLike, currency = "SAR"): string {
  const display = moneyForDisplay(amount);
  if (!Number.isFinite(display)) return "";
  const code = currency.trim().toUpperCase();
  if (!isIsoCurrency(code)) {
    const number = formatNumber(locale, display, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return currency ? `${number} ${currency}` : number;
  }

  return new Intl.NumberFormat(intlLocale(locale), {
    style: "currency",
    currency: code,
    currencyDisplay: "code",
    numberingSystem: "latn",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(display);
}
