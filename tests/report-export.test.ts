import { describe, expect, it } from "vitest";
import { parseReportExportQuery } from "@/lib/workflow/report-export";

describe("financial report export selection", () => {
  it("keeps the summary CSV default when the caller omits both", () => {
    expect(parseReportExportQuery({ report: null, format: null })).toEqual({
      ok: true,
      report: "summary",
      format: "csv",
    });
  });

  it("accepts each report the finance screen can request", () => {
    for (const report of [
      "summary",
      "revenue",
      "products",
      "suppliers",
      "conversion",
      "failed",
      "reconciliation",
      "productivity",
    ]) {
      expect(parseReportExportQuery({ report, format: "xlsx" })).toEqual({
        ok: true,
        report,
        format: "xlsx",
      });
    }
  });

  it("refuses an unknown report instead of returning the summary", () => {
    expect(parseReportExportQuery({ report: "payroll", format: "csv" })).toEqual({
      ok: false,
      error: "Unknown report.",
    });
  });

  it("refuses an unknown format instead of returning CSV", () => {
    expect(parseReportExportQuery({ report: "summary", format: "pdf" })).toEqual({
      ok: false,
      error: "Unknown format.",
    });
  });
});
