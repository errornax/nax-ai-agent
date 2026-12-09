"use client";

import { localizeApiError } from "@/lib/i18n/api-errors";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatPercent,
  formatTime,
  type DateInput,
} from "@/lib/i18n/format";
import type { MoneyLike } from "@/lib/money";
import { useI18n } from "./I18nProvider";

/**
 * Formatting bound to the active locale.
 *
 * Client components use this so a language change reformats amounts and
 * dates without each screen calling Intl itself.
 */
export function useFormat() {
  const { locale } = useI18n();

  return {
    locale,
    money: (amount: MoneyLike, currency?: string) => formatMoney(locale, amount, currency),
    number: (
      amount: number,
      maximumFractionDigits = 0,
      minimumFractionDigits?: number,
    ) => formatNumber(locale, amount, { maximumFractionDigits, minimumFractionDigits }),
    percent: (percent: MoneyLike, fractionDigits?: number) =>
      formatPercent(locale, percent, fractionDigits),
    date: (value: DateInput) => formatDate(locale, value),
    time: (value: DateInput) => formatTime(locale, value),
    dateTime: (value: DateInput) => formatDateTime(locale, value),
    apiError: (message: string | null | undefined) => localizeApiError(locale, message),
  };
}
