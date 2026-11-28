"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";

const REPORTS = [
  { value: "summary", label: "Financial summary" },
  { value: "revenue", label: "Revenue over time" },
  { value: "products", label: "Product profitability" },
  { value: "suppliers", label: "Supplier profitability" },
  { value: "conversion", label: "Order conversion" },
  { value: "failed", label: "Failed orders" },
  { value: "reconciliation", label: "Payment reconciliation" },
  { value: "productivity", label: "Employee productivity" },
];

/**
 * The report export bar.
 *
 * The date filters and the report selection feed the export endpoint, which
 * generates the file from exactly the same functions the screen uses.
 */
export function ReportExportBar({ from, to }: { from: string; to: string }) {
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState(to);
  const [report, setReport] = useState("summary");

  function download(format: "csv" | "xlsx") {
    const params = new URLSearchParams({ report, from: start, to: end, format });
    window.location.href = `/api/reports/export?${params.toString()}`;
  }

  return (
    <div className="nx-panel flex flex-wrap items-end gap-3 p-4">
      <div>
        <label
          htmlFor="report-from"
          className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
        >
          From
        </label>
        <Input
          id="report-from"
          type="date"
          value={start}
          onChange={(event) => setStart(event.target.value)}
          className="mt-1.5"
        />
      </div>

      <div>
        <label
          htmlFor="report-to"
          className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
        >
          To
        </label>
        <Input
          id="report-to"
          type="date"
          value={end}
          onChange={(event) => setEnd(event.target.value)}
          className="mt-1.5"
        />
      </div>

      <div className="min-w-48">
        <label
          htmlFor="report-select"
          className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
        >
          Report
        </label>
        <Select
          id="report-select"
          value={report}
          onChange={(event) => setReport(event.target.value)}
          options={REPORTS}
          className="mt-1.5"
        />
      </div>

      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={() => download("csv")}>
          Export CSV
        </Button>
        <Button type="button" variant="primary" onClick={() => download("xlsx")}>
          Export Excel
        </Button>
      </div>
    </div>
  );
}
