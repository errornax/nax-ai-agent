"use client";

import { motion } from "framer-motion";
import { useTranslation } from "@/components/providers/I18nProvider";

export interface ChartDatum {
  label: string;
  value: number;
  secondary?: number;
}

export interface BarChartProps {
  data: ChartDatum[];
  height?: number;
  /** Formats the tooltip / axis value. */
  formatValue?: (value: number) => string;
  emptyMessage?: string;
}

/**
 * A minimal horizontal bar chart built on CSS grid and framer-motion.
 *
 * Deliberately dependency-free: no charting library, no fake data. When the
 * data array is empty the chart renders a clear empty state rather than an
 * empty axis.
 */
export function BarChart({
  data,
  height = 180,
  formatValue = (value) => String(value),
  emptyMessage,
}: BarChartProps) {
  const t = useTranslation();
  const message = emptyMessage ?? t("chart.empty");
  if (data.length === 0) {
    return (
      <div
        className="grid place-items-center rounded-[10px] border border-dashed border-[var(--nx-border-strong)] text-[0.8125rem] text-[var(--nx-text-muted)]"
        style={{ height }}
      >
        {message}
      </div>
    );
  }

  const max = Math.max(...data.map((d) => Math.max(d.value, d.secondary ?? 0)), 1);

  return (
    <div className="flex flex-col gap-3" style={{ minHeight: height }}>
      {data.map((datum, index) => (
        <div key={datum.label} className="group">
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[0.8125rem]">
            <span className="truncate text-[var(--nx-text-secondary)]">{datum.label}</span>
            <span className="shrink-0 tabular-nums text-[var(--nx-text)]">
              {formatValue(datum.value)}
            </span>
          </div>

          <div
            className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--nx-surface-inset)]"
            role="img"
            aria-label={`${datum.label}: ${formatValue(datum.value)}`}
          >
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${(datum.value / max) * 100}%` }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1], delay: index * 0.04 }}
              className="h-full rounded-full bg-[var(--nx-chart-1)]"
            />
          </div>

          {datum.secondary != null && (
            <div className="mt-1 flex h-1 w-full overflow-hidden rounded-full bg-[var(--nx-surface-inset)]">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${(datum.secondary / max) * 100}%` }}
                transition={{
                  duration: 0.5,
                  ease: [0.22, 1, 0.36, 1],
                  delay: 0.06 + index * 0.04,
                }}
                className="h-full rounded-full bg-[var(--nx-chart-2)] opacity-70"
              />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export interface SparklineProps {
  values: number[];
  width?: number;
  height?: number;
  stroke?: string;
}

/** A compact sparkline for inline metric trends. */
export function Sparkline({
  values,
  width = 120,
  height = 32,
  stroke = "var(--nx-chart-1)",
}: SparklineProps) {
  if (values.length < 2) {
    return <div style={{ width, height }} aria-hidden />;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * width;
      const y = height - ((value - min) / range) * (height - 4) - 2;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden>
      <polyline
        points={points}
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
