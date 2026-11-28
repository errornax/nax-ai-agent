import { prisma } from "@/lib/prisma";
import { OrderStatusTimeline } from "@/components/storefront/OrderStatusTimeline";
import { TrackOrderForm } from "@/components/storefront/TrackOrderForm";
import { PaymentReportForm } from "@/components/storefront/PaymentReportForm";
import { customerStageLabel } from "@/lib/workflow/customer-progress";

/**
 * The customer-visible label for a payment status.
 *
 * The internal payment statuses name the verification machinery. The customer
 * only needs to know whether their payment is confirmed, on its way, or
 * needs their attention.
 */
function customerPaymentLabel(status: string): string {
  switch (status) {
    case "PAYMENT_VERIFIED":
    case "ADMIN_APPROVED":
      return "Confirmed";
    case "UNPAID":
      return "Not yet paid";
    case "AWAITING_TRANSFER":
    case "RECEIPT_UPLOADED":
    case "UNDER_VERIFICATION":
    case "AWAITING_ADMIN_APPROVAL":
      return "Being verified";
    case "PAYMENT_MISMATCH":
      return "Does not match — please contact us";
    case "PAYMENT_NOT_FOUND":
      return "Not found in our bank records yet";
    case "MANUAL_REVIEW_REQUIRED":
      return "Under review";
    case "REJECTED":
      return "Not accepted";
    case "REFUNDED":
      return "Refunded";
    default:
      return "In progress";
  }
}

export const dynamic = "force-dynamic";

interface TrackPageProps {
  searchParams: Promise<{ ref?: string; code?: string }>;
}

export default async function TrackOrderPage({ searchParams }: TrackPageProps) {
  const { ref, code } = await searchParams;

  // The tracking code is required — the order reference alone is not enough.
  const tracking =
    ref && code
      ? await prisma.orderTracking.findFirst({
          where: { accessCode: code.toUpperCase(), order: { reference: ref } },
          include: {
            order: {
              include: {
                customer: true,
                items: true,
                payments: true,
              },
            },
          },
        })
      : null;

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight text-[var(--nx-text)]">Track your order</h1>
      <p className="mt-1.5 text-sm text-[var(--nx-text-muted)]">
        Enter your order number and the tracking reference from your confirmation.
      </p>

      <div className="mt-6">
        <TrackOrderForm defaultReference={ref ?? ""} defaultCode={code ?? ""} />
      </div>

      {ref && code && !tracking && (
        <div className="nx-panel mt-4 p-5">
          <p className="text-sm font-medium text-[var(--nx-text)]">Order not found</p>
          <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
            No order matches that combination of order number and tracking reference. Please check
            both values and try again.
          </p>
        </div>
      )}

      {tracking && (
        <div className="mt-4 space-y-4">
          <section className="nx-panel overflow-hidden">
            <div className="border-b border-[var(--nx-border)] px-5 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-mono text-sm font-semibold text-[var(--nx-accent)]">
                  {tracking.order.reference}
                </h2>
                <span className="nexus-badge text-[var(--nx-text-muted)]">
                  {customerStageLabel(tracking.order.status)}
                </span>
              </div>
              <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
                Placed {new Date(tracking.order.createdAt).toLocaleString()}
              </p>
            </div>

            <ul className="divide-y divide-[var(--nx-border-subtle)]">
              {tracking.order.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span className="min-w-0 text-sm text-[var(--nx-text-secondary)]">
                    {item.name}
                    <span className="ms-2 text-xs text-[var(--nx-text-subtle)]">
                      × {item.quantity}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm tabular-nums text-[var(--nx-text)]">
                    {(item.unitPrice * item.quantity).toFixed(2)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="flex items-center justify-between border-t border-[var(--nx-border)] px-5 py-3">
              <span className="text-sm font-medium text-[var(--nx-text)]">Total</span>
              <span className="text-sm font-semibold tabular-nums text-[var(--nx-text)]">
                {tracking.order.totalAmount.toFixed(2)} {tracking.order.currency}
              </span>
            </div>
          </section>

          <section className="nx-panel p-5">
            <h2 className="text-sm font-semibold text-[var(--nx-text)]">Progress</h2>
            <div className="mt-4">
              <OrderStatusTimeline status={tracking.order.status} />
            </div>
          </section>

          {tracking.order.payments.length > 0 && (
            <section className="nx-panel p-5">
              <h2 className="text-sm font-semibold text-[var(--nx-text)]">Payment</h2>
              <dl className="mt-3 space-y-2 text-sm">
                {tracking.order.payments.map((payment) => (
                  <div key={payment.id} className="flex justify-between gap-3">
                    <dt className="text-[var(--nx-text-muted)]">
                      {payment.provider === "urpay" ? "urpay transfer" : "Al Rajhi Bank transfer"}
                    </dt>
                    <dd className="text-[var(--nx-text)]">
                      {customerPaymentLabel(payment.status)}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {tracking.order.status === "AWAITING_CUSTOMER_PAYMENT" && (
            <PaymentReportForm
              orderId={tracking.order.id}
              amount={tracking.order.totalAmount}
              currency={tracking.order.currency}
            />
          )}
        </div>
      )}
    </div>
  );
}
