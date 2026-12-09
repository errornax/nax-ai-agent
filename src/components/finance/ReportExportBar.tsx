"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useTranslation } from "@/components/providers/I18nProvider";
import type { TranslationKey } from "@/lib/i18n/translations";

const REPORTS: Array<{ value: string; label: TranslationKey }> = [
  { value: "summary", label: "finance.report.summary" },
  { value: "revenue", label: "finance.report.revenue" },
  { value: "products", label: "finance.report.products" },
  { value: "suppliers", label: "finance.report.suppliers" },
  { value: "conversion", label: "finance.report.conversion" },
  { value: "failed", label: "finance.report.failed" },
  { value: "reconciliation", label: "finance.report.reconciliation" },
  { value: "productivity", label: "finance.report.productivity" },
];

/**
 * The report export bar.
 *
 * The date filters and the report selection feed the export endpoint, which
 * generates the file from exactly the same functions the screen uses.
 */
export function ReportExportBar({ from, to }: { from: string; to: string }) {
  const t = useTranslation();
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
          {t("finance.from")}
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
          {t("finance.to")}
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
          {t("finance.report")}
        </label>
        <Select
          id="report-select"
          value={report}
          onChange={(event) => setReport(event.target.value)}
          options={REPORTS.map((item) => ({ value: item.value, label: t(item.label) }))}
          className="mt-1.5"
        />
      </div>

      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={() => download("csv")}>
          {t("finance.exportCsv")}
        </Button>
        <Button type="button" variant="primary" onClick={() => download("xlsx")}>
          {t("finance.exportExcel")}
        </Button>
      </div>
    </div>
  );
}
