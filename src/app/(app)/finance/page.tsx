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
        title="Finance"
        description="Every figure is computed from actual order, payment and purchase records."
        breadcrumbs={[{ label: "Finance" }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {from.toLocaleDateString()} – {to.toLocaleDateString()}
          </span>
        }
      />

      <div className="mb-4">
        <ReportExportBar from={from.toISOString().slice(0, 10)} to={to.toISOString().slice(0, 10)} />
      </div>

      {/* Headline figures */}
      <dl className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="Total sales" value={summary.totalSales} currency={summary.currency} />
        <Metric label="Verified payments" value={summary.verifiedPayments} currency={summary.currency} />
        <Metric label="Pending payments" value={summary.pendingPayments} currency={summary.currency} />
        <Metric label="Supplier expenses" value={summary.supplierExpenses} currency={summary.currency} />
        <Metric label="Gross profit" value={summary.grossProfit} currency={summary.currency} />
        <Metric label="Net profit" value={summary.netProfit} currency={summary.currency} />
        <Metric label="Outstanding orders" value={summary.outstandingOrders} />
        <Metric label="Failed orders" value={summary.failedOrders} />
      </dl>

      <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <section className="nx-panel p-5">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              Revenue over time
            </h2>
            <div className="mt-4">
              <RevenueChart buckets={buckets} />
            </div>
          </section>

          <section className="nx-panel overflow-hidden">
            <div className="border-b border-[var(--nx-border)] px-4 py-3">
              <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
                Product profitability
              </h2>
            </div>
            {profitability.length === 0 ? (
              <EmptyState
                title="No sales in this period"
                description="Product profitability appears once orders exist."
              />
            ) : (
              <table className="w-full text-[0.8125rem]">
                <thead>
                  <tr className="border-b border-[var(--nx-border)] text-start text-xs text-[var(--nx-text-muted)]">
                    <th className="px-4 py-2.5 text-start font-medium">Product</th>
                    <th className="px-4 py-2.5 text-end font-medium">Revenue</th>
                    <th className="px-4 py-2.5 text-end font-medium">Cost</th>
                    <th className="px-4 py-2.5 text-end font-medium">Profit</th>
                    <th className="px-4 py-2.5 text-end font-medium">Margin</th>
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
                        {entry.revenue.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-end tabular-nums text-[var(--nx-text-muted)]">
                        {entry.cost.toFixed(2)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-end tabular-nums ${
                          entry.profit < 0 ? "text-[var(--nx-error)]" : "text-[var(--nx-text)]"
                        }`}
                      >
                        {entry.profit.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-end tabular-nums text-[var(--nx-text-muted)]">
                        {entry.marginPercent.toFixed(1)}%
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
              Order conversion
            </h2>
            <dl className="mt-3 space-y-2.5 text-[0.8125rem]">
              <Row label="Orders placed" value={conversion.placed} />
              <Row label="Reached payment" value={conversion.paid} />
              <Row label="Delivered" value={conversion.delivered} />
              <Row label="Failed or cancelled" value={conversion.cancelled} />
              <Row label="Conversion rate" value={`${conversion.conversionRate}%`} />
              <Row label="Delivery rate" value={`${conversion.deliveryRate}%`} />
            </dl>
          </section>

          <section className="nx-panel p-4">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              Payment reconciliation
            </h2>
            <dl className="mt-3 space-y-2.5 text-[0.8125rem]">
              <Row label="Unmatched transactions" value={unmatched.transactions.length} />
              <Row label="Payments needing review" value={unmatched.payments.length} />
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
                      {payment.status.replace(/_/g, " ").toLowerCase()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="nx-panel p-4">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              Ledger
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
}: {
  label: string;
  value: number;
  currency?: string;
}) {
  return (
    <div className="nx-panel p-4">
      <dt className="nx-eyebrow">{label}</dt>
      <dd className="mt-1.5 text-lg font-semibold tabular-nums text-[var(--nx-text)]">
        {currency ? `${value.toFixed(2)} ${currency}` : value}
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
              {entry.amount.toFixed(2)}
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
