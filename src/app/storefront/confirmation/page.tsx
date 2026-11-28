import { prisma } from "@/lib/prisma";
import { getPaymentInstructions } from "@/modules/payments/instructions";
import { PaymentInstructionsPanel } from "@/components/storefront/PaymentInstructionsPanel";
import { OrderStatusTimeline } from "@/components/storefront/OrderStatusTimeline";
import { PaymentReportForm } from "@/components/storefront/PaymentReportForm";

export const dynamic = "force-dynamic";

interface ConfirmationPageProps {
  searchParams: Promise<{ ref?: string; code?: string }>;
}

export default async function ConfirmationPage({ searchParams }: ConfirmationPageProps) {
  const { ref, code } = await searchParams;

  const order = ref
    ? await prisma.order.findUnique({
        where: { reference: ref },
        include: {
          customer: true,
          items: true,
          payments: true,
          storefrontItems: true,
        },
      })
    : null;

  const instructions = await getPaymentInstructions();

  if (!order) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <div className="nx-panel px-6 py-14 text-center">
          <p className="text-sm font-medium text-[var(--nx-text)]">Order not found</p>
          <p className="mx-auto mt-1.5 max-w-sm text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
            We could not find an order with that reference. Check the number on your confirmation,
            or look it up on the order tracking page.
          </p>
        </div>
      </div>
    );
  }

  const payment = order.payments[0];

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      {/* Confirmation header */}
      <div className="nx-panel overflow-hidden">
        <div className="border-b border-[var(--nx-border)] bg-[var(--nx-success-muted)] px-5 py-5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--nx-success)] text-white">
              <svg width="17" height="17" viewBox="0 0 16 16" fill="none" aria-hidden>
                <path
                  d="m3.5 8.5 3 3 6-6.5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-[var(--nx-text)]">
                Order received
              </h1>
              <p className="mt-1 text-sm text-[var(--nx-text-secondary)]">
                Thank you, {order.customer.name}. Your order has been recorded.
              </p>
            </div>
          </div>
        </div>

        <dl className="grid gap-px bg-[var(--nx-border-subtle)] sm:grid-cols-3">
          <div className="bg-[var(--nx-surface)] px-5 py-4">
            <dt className="nx-eyebrow">Order number</dt>
            <dd className="mt-1 font-mono text-sm font-semibold text-[var(--nx-accent)]">
              {order.reference}
            </dd>
          </div>
          <div className="bg-[var(--nx-surface)] px-5 py-4">
            <dt className="nx-eyebrow">Tracking reference</dt>
            <dd className="mt-1 font-mono text-sm font-semibold text-[var(--nx-text)]">
              {code ?? "—"}
            </dd>
          </div>
          <div className="bg-[var(--nx-surface)] px-5 py-4">
            <dt className="nx-eyebrow">Total</dt>
            <dd className="mt-1 text-sm font-semibold tabular-nums text-[var(--nx-text)]">
              {order.totalAmount.toFixed(2)} {order.currency}
            </dd>
          </div>
        </dl>
      </div>

      {/* Order status */}
      <section className="nx-panel mt-4 p-5">
        <h2 className="text-sm font-semibold text-[var(--nx-text)]">Order status</h2>
        <p className="mt-1 text-xs text-[var(--nx-text-muted)]">
          Your order is currently awaiting payment. It will only be delivered after the payment is
          received and verified, and an administrator authorises delivery.
        </p>
        <div className="mt-4">
          <OrderStatusTimeline status={order.status} />
        </div>
      </section>

      {/* Items */}
      <section className="nx-panel mt-4 overflow-hidden">
        <div className="border-b border-[var(--nx-border)] px-5 py-3">
          <h2 className="text-sm font-semibold text-[var(--nx-text)]">Your items</h2>
        </div>
        <ul className="divide-y divide-[var(--nx-border-subtle)]">
          {order.items.map((item) => (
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
      </section>

      {/* Payment instructions */}
      <PaymentInstructionsPanel
        instructions={instructions}
        amount={order.totalAmount}
        currency={order.currency}
        reference={order.reference}
        paymentMethod={payment?.provider ?? null}
      />

      {/* The payment report form is only shown while the order is still
          awaiting payment. */}
      {order.status === "AWAITING_CUSTOMER_PAYMENT" && (
        <PaymentReportForm
          orderId={order.id}
          amount={order.totalAmount}
          currency={order.currency}
        />
      )}

      <p className="mt-6 text-center text-xs text-[var(--nx-text-muted)]">
        Keep your order number and tracking reference — you will need them to check progress.
      </p>
    </div>
  );
}
