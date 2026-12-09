import { employeeDisplayName } from "@/lib/employees/display-name";
import { moneyString } from "@/lib/money";
import { getRequestLocale } from "@/lib/i18n/request-locale";
import { enforceApiPermission } from "@/modules/auth/guards";
import {
  financialSummary,
  revenueByPeriod,
  productProfitability,
  supplierProfitability,
  orderConversion,
  failedOrders,
  employeeProductivity,
  unmatchedPayments,
} from "@/lib/services/reporting-service";
import { toCsv, toXlsx, type ExportColumn } from "@/lib/services/export-service";
import { parseReportExportQuery } from "@/lib/workflow/report-export";

export const dynamic = "force-dynamic";

/**
 * Export a financial report as CSV or Excel.
 *
 * The export uses exactly the same functions as the on-screen report, so a
 * downloaded file can never disagree with the screen.
 */
export async function GET(request: Request) {
  const auth = await enforceApiPermission("financial.view");
  if (auth instanceof Response) return auth;

  const locale = await getRequestLocale();

  const url = new URL(request.url);
  const selection = parseReportExportQuery({
    report: url.searchParams.get("report"),
    format: url.searchParams.get("format"),
  });
  if (!selection.ok) {
    return Response.json(
      { error: selection.error },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawFrom = url.searchParams.get("from");
  const rawTo = url.searchParams.get("to");
  const parsedFrom = parseDate(rawFrom);
  const parsedTo = parseDate(rawTo);
  if ((rawFrom && !parsedFrom) || (rawTo && !parsedTo)) {
    return Response.json(
      { error: "Invalid date." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const report = selection.report;
  const format = selection.format;
  const to = parsedTo ?? new Date();
  const from = parsedFrom ?? new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);

  const range = { from, to };

  let columns: ExportColumn<Record<string, unknown>>[] = [];
  let rows: Record<string, unknown>[] = [];
  let filename: string = report;

  switch (report) {
    case "revenue": {
      const buckets = await revenueByPeriod(range, "daily");
      columns = [
        { header: "Period", value: (row) => String(row.label) },
        { header: "Revenue", value: (row) => String(row.revenue) },
        { header: "Cost", value: (row) => String(row.cost) },
        { header: "Profit", value: (row) => (row.profit == null ? "NOT_RECORDED" : String(row.profit)) },
        { header: "Cost status", value: (row) => String(row.costStatus ?? "") },
        { header: "Orders", value: (row) => Number(row.orderCount) },
      ];
      rows = buckets as unknown as Record<string, unknown>[];
      filename = "revenue";
      break;
    }

    case "products": {
      const entries = await productProfitability(range);
      columns = [
        { header: "Product", value: (row) => String(row.name) },
        { header: "SKU", value: (row) => String(row.sku) },
        { header: "Units", value: (row) => Number(row.units) },
        { header: "Realized revenue", value: (row) => String(row.revenue) },
        { header: "Pending", value: (row) => String(row.pendingAmount) },
        { header: "Cost", value: (row) => (row.cost == null ? "NOT_RECORDED" : String(row.cost)) },
        { header: "Cost status", value: (row) => String(row.costStatus) },
        { header: "Profit", value: (row) => (row.profit == null ? "NOT_RECORDED" : String(row.profit)) },
        { header: "Margin %", value: (row) => (row.marginPercent == null ? "NOT_RECORDED" : String(row.marginPercent)) },
      ];
      rows = entries as unknown as Record<string, unknown>[];
      filename = "product-profitability";
      break;
    }

    case "suppliers": {
      const entries = await supplierProfitability(range);
      columns = [
        { header: "Supplier", value: (row) => String(row.name) },
        { header: "Purchases", value: (row) => Number(row.purchases) },
        { header: "Revenue", value: (row) => String(row.revenue) },
        { header: "Cost", value: (row) => (row.cost == null ? "NOT_RECORDED" : String(row.cost)) },
        { header: "Cost status", value: (row) => String(row.costStatus) },
        { header: "Profit", value: (row) => (row.profit == null ? "NOT_RECORDED" : String(row.profit)) },
        { header: "Margin %", value: (row) => (row.marginPercent == null ? "NOT_RECORDED" : String(row.marginPercent)) },
      ];
      rows = entries as unknown as Record<string, unknown>[];
      filename = "supplier-profitability";
      break;
    }

    case "conversion": {
      const conversion = await orderConversion(range);
      columns = [
        { header: "Metric", value: (row) => String(row.metric) },
        { header: "Value", value: (row) => (typeof row.value === "string" ? row.value : Number(row.value)) },
      ];
      rows = [
        { metric: "Orders placed", value: conversion.placed },
        { metric: "Reached payment", value: conversion.paid },
        { metric: "Delivered", value: conversion.delivered },
        { metric: "Failed or cancelled", value: conversion.cancelled },
        { metric: "Conversion rate %", value: conversion.conversionRate },
        { metric: "Delivery rate %", value: conversion.deliveryRate },
        { metric: "Order value", value: conversion.orderValue },
      ];
      filename = "order-conversion";
      break;
    }

    case "failed": {
      const orders = await failedOrders(range);
      columns = [
        { header: "Order", value: (row) => String(row.reference) },
        { header: "Customer", value: (row) => String(row.customerName) },
        { header: "Email", value: (row) => String(row.customerEmail) },
        { header: "Status", value: (row) => String(row.status) },
        { header: "Amount", value: (row) => String(row.amount) },
        { header: "Currency", value: (row) => String(row.currency) },
        { header: "Placed", value: (row) => String(row.placedAt) },
      ];
      rows = orders.map((order) => ({
        reference: order.reference,
        customerName: order.customer.name,
        customerEmail: order.customer.email,
        status: order.status,
        amount: moneyString(order.totalAmount),
        currency: order.currency,
        placedAt: order.createdAt.toISOString(),
      }));
      filename = "failed-orders";
      break;
    }

    case "reconciliation": {
      const unmatched = await unmatchedPayments();
      columns = [
        { header: "Type", value: (row) => String(row.type) },
        { header: "Reference", value: (row) => String(row.reference) },
        { header: "Amount", value: (row) => String(row.amount) },
        { header: "Currency", value: (row) => String(row.currency) },
        { header: "Status", value: (row) => String(row.status) },
        { header: "Note", value: (row) => String(row.note ?? "") },
      ];
      rows = [
        ...unmatched.transactions.map((transaction) => ({
          type: "bank transaction",
          reference: transaction.counterparty ?? transaction.id,
          amount: moneyString(transaction.amount),
          currency: transaction.currency,
          status: transaction.status,
          note: transaction.anomalyReason,
        })),
        ...unmatched.payments.map((payment) => ({
          type: "customer payment",
          reference: payment.order.reference,
          amount: moneyString(payment.amount),
          currency: payment.currency,
          status: payment.status,
          note: null,
        })),
      ];
      filename = "payment-reconciliation";
      break;
    }

    case "productivity": {
      const entries = await employeeProductivity(range);
      columns = [
        {
          header: "Employee",
          value: (row) => employeeDisplayName(String(row.role), locale, String(row.name)),
        },
        { header: "Role", value: (row) => String(row.role) },
        { header: "Title", value: (row) => String(row.title) },
        { header: "Actions recorded", value: (row) => Number(row.actions) },
      ];
      rows = entries as unknown as Record<string, unknown>[];
      filename = "employee-productivity";
      break;
    }

    case "summary": {
      const summary = await financialSummary(range);
      columns = [
        { header: "Metric", value: (row) => String(row.metric) },
        { header: "Value", value: (row) => (row.currency ? String(row.value) : Number(row.value)) },
        { header: "Currency", value: (row) => String(row.currency ?? "") },
      ];
      rows = [
        { metric: "Total sales", value: summary.totalSales, currency: summary.currency },
        { metric: "Verified payments", value: summary.verifiedPayments, currency: summary.currency },
        { metric: "Realized revenue", value: summary.realizedRevenue, currency: summary.currency },
        { metric: "Pending payments", value: summary.pendingPayments, currency: summary.currency },
        { metric: "Unknown supplier cost revenue", value: summary.unknownCostRevenue, currency: summary.currency },
        { metric: "Cost status", value: summary.costStatus, currency: "" },
        { metric: "Supplier expenses", value: summary.supplierExpenses, currency: summary.currency },
        { metric: "Fees", value: summary.fees, currency: summary.currency },
        { metric: "Gross profit", value: summary.grossProfit ?? "NOT_RECORDED", currency: summary.grossProfit == null ? "" : summary.currency },
        { metric: "Net profit", value: summary.netProfit ?? "NOT_RECORDED", currency: summary.netProfit == null ? "" : summary.currency },
        { metric: "Outstanding orders", value: summary.outstandingOrders, currency: "" },
        { metric: "Failed orders", value: summary.failedOrders, currency: "" },
        { metric: "Orders in period", value: summary.orderCount, currency: "" },
      ];
      filename = "financial-summary";
      break;
    }
  }

  const exportOptions = { filename, columns, rows };

  if (format === "xlsx") {
    const buffer = toXlsx(exportOptions);
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}.xlsx"`,
        "Content-Length": String(buffer.length),
      },
    });
  }

  const csv = toCsv(exportOptions);

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}.csv"`,
    },
  });
}

function parseDate(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
