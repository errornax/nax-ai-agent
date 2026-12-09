import { prisma } from "@/lib/prisma";
import { formatDate, formatDateTime, formatMoney } from "@/lib/i18n/format";
import { getCopy } from "@/lib/i18n/copy";
import { requirePermission } from "@/modules/auth/guards";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";
import { StatementImportForm } from "@/components/payments/StatementImportForm";
import { ReconciliationPanel } from "@/components/payments/ReconciliationPanel";

export const dynamic = "force-dynamic";

/**
 * The bank reconciliation console.
 *
 * Staff import a statement file they already hold, then run the matching
 * engine over the unmatched transactions. Nothing here requires bank
 * credentials, and nothing here verifies a payment on its own — a match
 * still has to be confirmed against the receiving account.
 */
export default async function ReconciliationPage() {
  await requirePermission("bank_statements.import");
  const { locale, t } = await getCopy();

  const [transactions, batches] = await Promise.all([
    prisma.bankTransaction.findMany({
      include: { importBatch: { select: { filename: true, createdAt: true } } },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 100,
    }),
    prisma.importBatch.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
  ]);

  const counts = {
    UNMATCHED: transactions.filter((t) => t.status === "UNMATCHED").length,
    MATCHED: transactions.filter((t) => t.status === "MATCHED").length,
    NEEDS_REVIEW: transactions.filter((t) => t.status === "NEEDS_REVIEW").length,
    DUPLICATE: transactions.filter((t) => t.status === "DUPLICATE").length,
  };

  return (
    <div>
      <PageHeader
        title={t("page.reconciliation.title")}
        description={t("page.reconciliation.subtitle")}
        breadcrumbs={[{ label: t("nav.payments"), href: "/payments" }, { label: t("page.reconciliation.title") }]}
      />

      <div className="grid gap-4 xl:grid-cols-[22rem_1fr]">
        <aside className="space-y-4">
          <section className="nx-panel p-4">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              Import a statement
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--nx-text-muted)]">
              CSV or Excel, exported from your bank. The importer never asks for and never stores
              bank login credentials.
            </p>
            <div className="mt-3">
              <StatementImportForm />
            </div>
          </section>

          <section className="nx-panel p-4">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">{t("common.summary")}</h2>
            <dl className="mt-3 space-y-2 text-[0.8125rem]">
              {(
                [
                  [t("recon.UNMATCHED"), counts.UNMATCHED],
                  [t("recon.MATCHED"), counts.MATCHED],
                  [t("recon.NEEDS_REVIEW"), counts.NEEDS_REVIEW],
                  [t("recon.DUPLICATE"), counts.DUPLICATE],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="text-[var(--nx-text-muted)]">{label}</dt>
                  <dd className="tabular-nums text-[var(--nx-text)]">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="nx-panel p-4">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">{t("payments.importHistory")}</h2>
            {batches.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--nx-text-subtle)]">{t("empty.reconciliationHistory")}</p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {batches.map((batch) => (
                  <li key={batch.id} className="text-xs">
                    <p className="truncate text-[var(--nx-text)]">{batch.filename}</p>
                    <p className="mt-0.5 text-[var(--nx-text-subtle)]">
                      {t("recon.batch", {
                        imported: batch.importedCount,
                        duplicate: batch.duplicateCount,
                      })}
                      {" · "}
                      {formatDateTime(locale, batch.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>

        <div className="space-y-4">
          <ReconciliationPanel />

          <section className="nx-panel overflow-hidden">
            <div className="border-b border-[var(--nx-border)] px-4 py-3">
              <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
                {t("recon.imported")}
              </h2>
            </div>

            {transactions.length === 0 ? (
              <EmptyState
                title={t("payments.noneImported")}
                description={t("empty.reconciliation")}
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("common.date")}</TableHead>
                    <TableHead align="end">{t("common.amount")}</TableHead>
                    <TableHead>{t("common.reference")}</TableHead>
                    <TableHead>{t("common.counterparty")}</TableHead>
                    <TableHead>{t("common.status")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {transactions.map((transaction) => (
                    <TableRow key={transaction.id}>
                      <TableCell className="whitespace-nowrap text-[var(--nx-text-muted)]">
                        {transaction.valueDate ? formatDate(locale, transaction.valueDate) : "—"}
                      </TableCell>
                      <TableCell align="end" className="tabular-nums">
                        <span
                          className={
                            transaction.direction === "debit"
                              ? "text-[var(--nx-text-muted)]"
                              : "text-[var(--nx-text)]"
                          }
                        >
                          {transaction.direction === "debit" ? "−" : "+"}
                          {formatMoney(locale, transaction.amount, transaction.currency)}
                        </span>
                      </TableCell>
                      <TableCell className="font-mono text-[0.6875rem] text-[var(--nx-text-muted)]">
                        {transaction.transactionReference ?? transaction.transferReference ?? "—"}
                      </TableCell>
                      <TableCell className="text-[var(--nx-text-secondary)]">
                        {transaction.counterparty ?? "—"}
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          tone={
                            transaction.status === "MATCHED"
                              ? "success"
                              : transaction.status === "NEEDS_REVIEW"
                                ? "warning"
                                : transaction.status === "DUPLICATE"
                                  ? "neutral"
                                  : "info"
                          }
                        >
                          {transaction.status === "MATCHED" ||
                          transaction.status === "UNMATCHED" ||
                          transaction.status === "NEEDS_REVIEW" ||
                          transaction.status === "DUPLICATE"
                            ? t(`recon.${transaction.status}`)
                            : transaction.status}
                        </StatusBadge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
