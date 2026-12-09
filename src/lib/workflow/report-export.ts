/**
 * The financial export the caller asked for.
 *
 * A missing report or format keeps the existing defaults. A value that is
 * present but not one of the reports on the finance screen is refused, so
 * the download cannot silently become a different report.
 */

export const REPORT_EXPORTS = [
  "summary",
  "revenue",
  "products",
  "suppliers",
  "conversion",
  "failed",
  "reconciliation",
  "productivity",
] as const;

export const REPORT_FORMATS = ["csv", "xlsx"] as const;

export type ReportExportName = (typeof REPORT_EXPORTS)[number];
export type ReportExportFormat = (typeof REPORT_FORMATS)[number];

export type ReportExportSelection =
  | { ok: true; report: ReportExportName; format: ReportExportFormat }
  | { ok: false; error: string };

export function parseReportExportQuery(input: {
  report: string | null;
  format: string | null;
}): ReportExportSelection {
  const report = input.report ?? "summary";
  const format = input.format ?? "csv";

  if (!(REPORT_EXPORTS as readonly string[]).includes(report)) {
    return { ok: false, error: "Unknown report." };
  }

  if (!(REPORT_FORMATS as readonly string[]).includes(format)) {
    return { ok: false, error: "Unknown format." };
  }

  return {
    ok: true,
    report: report as ReportExportName,
    format: format as ReportExportFormat,
  };
}
