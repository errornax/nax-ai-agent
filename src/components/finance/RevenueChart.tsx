"use client";

import { moneyForDisplay, type MoneyLike } from "@/lib/money";
import { BarChart } from "@/components/ui/Chart";
import { useFormat } from "@/components/providers/useFormat";
import { useTranslation } from "@/components/providers/I18nProvider";

interface Bucket {
  period: string;
  label: string;
  revenue: MoneyLike;
  cost: MoneyLike;
  profit: MoneyLike | null;
  orderCount: number;
}

/**
 * The revenue chart.
 *
 * It plots the recorded revenue against the recorded cost. It shows nothing
 * at all when there is no data, rather than a placeholder figure.
 */
export function RevenueChart({ buckets }: { buckets: Bucket[] }) {
  const { money } = useFormat();
  const t = useTranslation();
  if (buckets.length === 0) {
    return (
      <p className="py-8 text-center text-xs text-[var(--nx-text-subtle)]">
        {t("finance.noTransactions")}
      </p>
    );
  }

  return (
    <BarChart
      data={buckets.map((bucket) => ({
        label: bucket.label,
        value: moneyForDisplay(bucket.revenue),
        secondary: moneyForDisplay(bucket.cost),
      }))}
      height={220}
      formatValue={(value) => money(value)}
    />
  );
}
