import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/modules/auth/guards";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";
import { PaymentFilters } from "@/components/payments/PaymentFilters";
import { PAYMENT_STATUSES } from "@/lib/workflow/payment-verification";
import type { BadgeTone } from "@/components/ui/StatusBadge";

export const dynamic = "force-dynamic";

interface PaymentsPageProps {
  searchParams: Promise<{ q?: string; status?: string }>;
}

function paymentTone(status: string): BadgeTone {
  switch (status) {
    case "ADMIN_APPROVED":
    case "PAYMENT_VERIFIED":
      return "success";
    case "PAYMENT_MISMATCH":
    case "MANUAL_REVIEW_REQUIRED":
    case "REJECTED":
      return "error";
    case "AWAITING_ADMIN_APPROVAL":
      return "accent";
    case "UNDER_VERIFICATION":
      return "info";
    case "REFUNDED":
      return "warning";
    case "UNPAID":
    case "AWAITING_TRANSFER":
    case "RECEIPT_UPLOADED":
      return "neutral";
    default:
      return "neutral";
  }
}

export default async function PaymentsPage({ searchParams }: PaymentsPageProps) {
  await requirePermission("financial.view");

  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const status = params.status?.trim() ?? "";

  const payments = await prisma.payment.findMany({
    include: {
      order: { include: { customer: true } },
      receipts: { select: { id: true, filename: true, uploadedAt: true } },
    },
    where: {
      ...(status ? { status } : {}),
      ...(query
        ? {
            OR: [
              { order: { reference: { contains: query } } },
              { order: { customer: { email: { contains: query } } } },
              { order: { customer: { name: { contains: query } } } },
              { transferReference: { contains: query } },
              { gatewayReference: { contains: query } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  const awaitingApproval = payments.filter(
    (payment) => payment.status === "AWAITING_ADMIN_APPROVAL",
  ).length;

  return (
    <div>
      <PageHeader
        title="Payments"
        description="Incoming payments, their verification state and the evidence attached. A receipt image is supporting evidence only — it never verifies a payment on its own."
        breadcrumbs={[{ label: "Payments" }]}
        actions={
          awaitingApproval > 0 ? (
            <StatusBadge tone="accent" dot>
              {awaitingApproval} awaiting approval
            </StatusBadge>
          ) : undefined
        }
      />

      <div className="mb-4">
        <PaymentFilters
          statuses={PAYMENT_STATUSES.map((value) => ({ value, label: value.replace(/_/g, " ") }))}
        />
      </div>

      <section className="nx-panel overflow-hidden">
        {payments.length === 0 ? (
          <EmptyState
            title="No payments found"
            description={
              query || status
                ? "No payment matches the current filter."
                : "Payments appear here once a customer reports a transfer."
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Order</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Method</TableHead>
                <TableHead align="end">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Evidence</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.map((payment) => (
                <TableRow key={payment.id}>
                  <TableCell>
                    <a
                      href={`/orders/${payment.orderId}`}
                      className="font-mono text-[0.8125rem] text-[var(--nx-accent)] transition hover:underline"
                    >
                      {payment.order.reference}
                    </a>
                    {payment.transferReference && (
                      <span className="mt-0.5 block font-mono text-[0.6875rem] text-[var(--nx-text-subtle)]">
                        ref {payment.transferReference}
                      </span>
                    )}
                  </TableCell>
                  <TableCell secondary={payment.order.customer.email}>
                    {payment.order.customer.name}
                  </TableCell>
                  <TableCell className="text-[var(--nx-text-secondary)]">
                    {payment.provider === "urpay" ? "urpay" : "Al Rajhi Bank"}
                  </TableCell>
                  <TableCell align="end" className="tabular-nums">
                    {payment.amount.toFixed(2)} {payment.currency}
                  </TableCell>
                  <TableCell>
                    <StatusBadge tone={paymentTone(payment.status)} dot>
                      {payment.status.replace(/_/g, " ").toLowerCase()}
                    </StatusBadge>
                  </TableCell>
                  <TableCell>
                    {payment.receipts.length > 0 ? (
                      <span className="text-xs text-[var(--nx-text-muted)]">
                        {payment.receipts.length} receipt
                        {payment.receipts.length === 1 ? "" : "s"}
                      </span>
                    ) : (
                      <span className="text-xs text-[var(--nx-text-subtle)]">—</span>
                    )}
                    {payment.gatewayReference && (
                      <span className="mt-0.5 block font-mono text-[0.6875rem] text-[var(--nx-text-subtle)]">
                        {payment.gatewayReference}
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
