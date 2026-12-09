import { moneyIsNegative, type MoneyLike } from "@/lib/money";
import { employeeDisplayName } from "@/lib/employees/display-name";
import { formatMoney, formatPercent } from "@/lib/i18n/format";
import { getCopy } from "@/lib/i18n/copy";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";
import { PurchaseExecutionForm } from "@/components/purchasing/PurchaseExecutionForm";

interface PurchaseRequestRow {
  id: string;
  orderId: string;
  status: string;
  quantity: number;
  unitCost: MoneyLike;
  totalCost: MoneyLike;
  revenueAmount: MoneyLike;
  expectedProfit: MoneyLike;
  marginPercent: MoneyLike;
  currency: string;
  externalReference?: string | null;
  supplier: { name: string };
  order: { id: string; reference: string; status: string };
  requester: { name: string; role: string } | null;
  decider: { name: string; role: string } | null;
  decisionNote: string | null;
  decidedAt: Date | null;
}

function statusTone(status: string) {
  switch (status) {
    case "approved":
      return "success" as const;
    case "rejected":
      return "error" as const;
    case "paused":
      return "warning" as const;
    case "executed":
      return "accent" as const;
    case "failed":
      return "error" as const;
    default:
      return "neutral" as const;
  }
}

/**
 * The list of purchase requests.
 *
 * A request that has been approved but not yet executed can be completed by
 * recording the supplier's reference — which is what happens when the
 * purchase is carried out through the human-assisted checkout.
 */
export async function PurchaseRequestTable({ requests }: { requests: PurchaseRequestRow[] }) {
  const { locale, t } = await getCopy();
  if (requests.length === 0) {
    return (
      <section className="nx-panel">
        <EmptyState
          title={t("empty.purchases.title")}
          description={t("empty.purchases.description")}
        />
      </section>
    );
  }

  return (
    <section className="nx-panel overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("common.order")}</TableHead>
            <TableHead>{t("common.supplier")}</TableHead>
            <TableHead align="center">{t("common.quantity")}</TableHead>
            <TableHead align="end">{t("approval.totalCost")}</TableHead>
            <TableHead align="end">{t("common.margin")}</TableHead>
            <TableHead>{t("common.status")}</TableHead>
            <TableHead>{t("common.record")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {requests.map((request) => (
            <TableRow key={request.id}>
              <TableCell>
                <a
                  href={`/orders/${request.orderId}`}
                  className="font-mono text-[0.8125rem] text-[var(--nx-accent)] transition hover:underline"
                >
                  {request.order.reference}
                </a>
                {request.requester && (
                  <span className="mt-0.5 block text-xs text-[var(--nx-text-subtle)]">
                    raised by{" "}
                    {employeeDisplayName(request.requester.role, locale, request.requester.name)}
                  </span>
                )}
              </TableCell>
              <TableCell className="text-[var(--nx-text-secondary)]">
                {request.supplier.name}
              </TableCell>
              <TableCell align="center" className="tabular-nums">
                {request.quantity}
              </TableCell>
              <TableCell align="end" className="tabular-nums">
                {formatMoney(locale, request.totalCost, request.currency)}
              </TableCell>
              <TableCell align="end" className="tabular-nums">
                <span
                  className={
                    moneyIsNegative(request.expectedProfit)
                      ? "text-[var(--nx-error)]"
                      : "text-[var(--nx-text)]"
                  }
                >
                  {formatMoney(locale, request.expectedProfit, request.currency)}
                </span>
                {request.marginPercent !== null && (
                  <span className="mt-0.5 block text-[0.6875rem] text-[var(--nx-text-subtle)]">
                    {formatPercent(locale, request.marginPercent)}
                  </span>
                )}
              </TableCell>
              <TableCell>
                <StatusBadge tone={statusTone(request.status)} dot>
                  {request.status}
                </StatusBadge>
              </TableCell>
              <TableCell>
                {request.status === "approved" ? (
                  <PurchaseExecutionForm purchaseRequestId={request.id} />
                ) : (
                  <span className="text-xs text-[var(--nx-text-subtle)]">—</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
