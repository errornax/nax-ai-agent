"use client";

import { BarChart } from "@/components/ui/Chart";

interface Bucket {
  period: string;
  label: string;
  revenue: number;
  cost: number;
  profit: number;
  orderCount: number;
}

/**
 * The revenue chart.
 *
 * It plots the recorded revenue against the recorded cost. It shows nothing
 * at all when there is no data, rather than a placeholder figure.
 */
export function RevenueChart({ buckets }: { buckets: Bucket[] }) {
  if (buckets.length === 0) {
    return (
      <p className="py-8 text-center text-xs text-[var(--nx-text-subtle)]">
        No transactions in this period.
      </p>
    );
  }

  return (
    <BarChart
      data={buckets.map((bucket) => ({
        label: bucket.label,
        value: bucket.revenue,
        secondary: bucket.cost,
      }))}
      height={220}
      formatValue={(value) => value.toFixed(2)}
      emptyMessage="No transactions in this period."
    />
  );
}
