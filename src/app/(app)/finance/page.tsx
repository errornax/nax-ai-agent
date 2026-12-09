import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { requirePermission } from "@/modules/auth/guards";
import { prisma } from "@/lib/prisma";
import {
  financialSummary,
  revenueByPeriod,
  orderConversion,
  unmatchedPayments,
  productProfitability,
} from "@/lib/services/reporting-service";
import { ReportExportBar } from "@/components/finance/ReportExportBar";
import { RevenueChart } from "@/components/finance/RevenueChart";
import { moneyIsNegative } from "@/lib/money";
import { formatDate, formatMoney, formatNumber, formatPercent } from "@/lib/i18n/format";
import { getCopy } from "@/lib/i18n/copy";
import { paymentStatusLabel } from "@/lib/i18n/labels";

export const dynamic = "force-dynamic";

/**
 * Finance.
 *
 * Guarded by the `financial.view` permission, which only the SUPER_ADMIN and
 * FINANCE roles hold. Everyone else is redirected before any data is queried.
 *
 * Every figure below is computed from actual database records.
 */
export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  await requirePermission("financial.view");
  const { locale, t } = await getCopy();

  const params = await searchParams;

  const to = params.to ? new Date(params.to) : new Date();
  const from = params.from ? new Date(params.from) : new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);

  const range = { from, to };

  const [summary, buckets, conversion, unmatched, profitability] = await Promise.all([
    financialSummary(range),
    revenueByPeriod(range, "daily"),
    orderConversion(range),
    unmatchedPayments(),
    productProfitability(range),
  ]);

  return (
    <div>
      <PageHeader
        title={t("page.finance.title")}
        description={t("page.finance.subtitle")}
        breadcrumbs={[{ label: t("nav.finance") }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {formatDate(locale, from)} – {formatDate(locale, to)}
          </span>
        }
      />

      <div className="mb-4">
        <ReportExportBar from={from.toISOString().slice(0, 10)} to={to.toISOString().slice(0, 10)} />
      </div>

      {/* Headline figures */}
      <dl className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label={t("finance.sales")} value={summary.totalSales} currency={summary.currency} locale={locale} />
        <Metric label={t("finance.realized")} value={summary.realizedRevenue} currency={summary.currency} locale={locale} />
        <Metric label={t("finance.pending")} value={summary.pendingPayments} currency={summary.currency} locale={locale} />
        <Metric label={t("finance.unknownCost")} value={summary.unknownCostRevenue} currency={summary.currency} locale={locale} />
        <Metric label={t("finance.expenses")} value={summary.supplierExpenses} currency={summary.currency} locale={locale} />
        <Metric
          label={t("finance.gross")}
          value={summary.grossProfit ?? t("finance.costNotRecorded")}
          currency={summary.grossProfit == null ? undefined : summary.currency}
          locale={locale}
        />
        <Metric
          label={t("finance.net")}
          value={summary.netProfit ?? t("finance.costNotRecorded")}
          currency={summary.netProfit == null ? undefined : summary.currency}
          locale={locale}
        />
        <Metric label={t("finance.outstanding")} value={summary.outstandingOrders} locale={locale} />
        <Metric label={t("finance.failed")} value={summary.failedOrders} locale={locale} />
      </dl>

      <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <section className="nx-panel p-5">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              {t("finance.report.revenue")}
            </h2>
            <div className="mt-4">
              <RevenueChart buckets={buckets} />
            </div>
          </section>

          <section className="nx-panel overflow-hidden">
            <div className="border-b border-[var(--nx-border)] px-4 py-3">
              <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
                {t("finance.profitability")}
              </h2>
            </div>
            {profitability.length === 0 ? (
              <EmptyState
                title={t("finance.noSales")}
                description={t("empty.finance")}
              />
            ) : (
              <table className="w-full text-[0.8125rem]">
                <thead>
                  <tr className="border-b border-[var(--nx-border)] text-start text-xs text-[var(--nx-text-muted)]">
                    <th className="px-4 py-2.5 text-start font-medium">{t("common.product")}</th>
                    <th className="px-4 py-2.5 text-end font-medium">{t("finance.realized")}</th>
                    <th className="px-4 py-2.5 text-end font-medium">{t("finance.pending")}</th>
                    <th className="px-4 py-2.5 text-end font-medium">{t("common.cost")}</th>
                    <th className="px-4 py-2.5 text-end font-medium">{t("common.profit")}</th>
                    <th className="px-4 py-2.5 text-end font-medium">{t("common.margin")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nx-border-subtle)]">
                  {profitability.map((entry) => (
                    <tr key={entry.productId}>
                      <td className="px-4 py-2.5 text-[var(--nx-text)]">
                        {entry.name}
                        <span className="ms-2 text-xs text-[var(--nx-text-subtle)]">{entry.sku}</span>
                      </td>
                      <td className="px-4 py-2.5 text-end tabular-nums">
                        {formatMoney(locale, entry.revenue, summary.currency)}
                      </td>
                      <td className="px-4 py-2.5 text-end tabular-nums text-[var(--nx-text-muted)]">
                        {formatMoney(locale, entry.pendingAmount, summary.currency)}
                      </td>
                      <td className="px-4 py-2.5 text-end tabular-nums text-[var(--nx-text-muted)]">
                        {entry.cost == null ? t("finance.costNotRecorded") : formatMoney(locale, entry.cost, summary.currency)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-end tabular-nums ${
                          entry.profit != null && moneyIsNegative(entry.profit) ? "text-[var(--nx-error)]" : "text-[var(--nx-text)]"
                        }`}
                      >
                        {entry.profit == null ? t("finance.costNotRecorded") : formatMoney(locale, entry.profit, summary.currency)}
                      </td>
                      <td className="px-4 py-2.5 text-end tabular-nums text-[var(--nx-text-muted)]">
                        {entry.marginPercent == null ? t("finance.costNotRecorded") : formatPercent(locale, entry.marginPercent)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>

        <aside className="space-y-4">
          <section className="nx-panel p-4">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              {t("finance.report.conversion")}
            </h2>
            <dl className="mt-3 space-y-2.5 text-[0.8125rem]">
              <Row label={t("finance.placed")} value={conversion.placed} />
              <Row label={t("finance.reached")} value={conversion.paid} />
              <Row label={t("finance.deliveredOrders")} value={conversion.delivered} />
              <Row label={t("finance.failedCancelled")} value={conversion.cancelled} />
              <Row label={t("finance.conversionRate")} value={formatPercent(locale, conversion.conversionRate)} />
              <Row label={t("finance.deliveryRate")} value={formatPercent(locale, conversion.deliveryRate)} />
            </dl>
          </section>

          <section className="nx-panel p-4">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              {t("finance.report.reconciliation")}
            </h2>
            <dl className="mt-3 space-y-2.5 text-[0.8125rem]">
              <Row label={t("finance.unmatchedTx")} value={unmatched.transactions.length} />
              <Row label={t("finance.paymentsReview")} value={unmatched.payments.length} />
            </dl>

            {unmatched.payments.length > 0 && (
              <ul className="mt-3 space-y-2 border-t border-[var(--nx-border-subtle)] pt-3">
                {unmatched.payments.slice(0, 6).map((payment) => (
                  <li key={payment.id} className="text-xs">
                    <a
                      href={`/orders/${payment.order.id}`}
                      className="font-mono text-[var(--nx-accent)] hover:underline"
                    >
                      {payment.order.reference}
                    </a>
                    <span className="ms-2 text-[var(--nx-text-muted)]">
                      {paymentStatusLabel(locale, payment.status)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="nx-panel p-4">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              {t("finance.ledger")}
            </h2>
            <LedgerPreview />
          </section>
        </aside>
      </div>
    </div>
  );
}

function Metric({
  label,
  value,
  currency,
  locale,
}: {
  label: string;
  value: number | string;
  currency?: string;
  locale: "ar" | "en";
}) {
  return (
    <div className="nx-panel p-4">
      <dt className="nx-eyebrow">{label}</dt>
      <dd className="mt-1.5 text-lg font-semibold tabular-nums text-[var(--nx-text)]">
        {currency
          ? formatMoney(locale, value, currency)
          : typeof value === "number"
            ? formatNumber(locale, value)
            : value}
      </dd>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-[var(--nx-text-muted)]">{label}</dt>
      <dd className="tabular-nums text-[var(--nx-text)]">{value}</dd>
    </div>
  );
}

async function LedgerPreview() {
  const { locale } = await getCopy();
  const entries = await prisma.ledgerEntry.findMany({
    orderBy: { createdAt: "desc" },
    take: 8,
    include: { order: { select: { reference: true } } },
  });

  if (entries.length === 0) {
    return (
      <p className="mt-2 text-xs text-[var(--nx-text-subtle)]">
        No ledger entries posted yet.
      </p>
    );
  }

  return (
    <ul className="mt-3 space-y-2">
      {entries.map((entry) => (
        <li key={entry.id} className="text-xs">
          <div className="flex justify-between gap-2">
            <span className="font-mono text-[var(--nx-text-muted)]">{entry.account}</span>
            <span
              className={`tabular-nums ${
                entry.direction === "credit"
                  ? "text-[var(--nx-success)]"
                  : "text-[var(--nx-text-secondary)]"
              }`}
            >
              {entry.direction === "credit" ? "+" : "−"}
              {formatMoney(locale, entry.amount)}
            </span>
          </div>
          {entry.order && (
            <p className="mt-0.5 font-mono text-[0.625rem] text-[var(--nx-text-subtle)]">
              {entry.order.reference}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
