import type { PaymentInstructions } from "@/modules/payments/instructions";

/**
 * Displays the administrator-configured transfer instructions.
 *
 * When they have not been configured the panel says so explicitly. No bank
 * details are ever substituted with placeholders.
 */
export function PaymentInstructionsPanel({
  instructions,
  amount,
  currency,
  reference,
  paymentMethod,
}: {
  instructions: PaymentInstructions;
  amount: number;
  currency: string;
  reference: string;
  paymentMethod: string | null;
}) {
  const methodLabel =
    paymentMethod === "urpay"
      ? "urpay transfer"
      : paymentMethod === "al_rajhi"
        ? "Al Rajhi Bank transfer"
        : "bank transfer";

  if (!instructions.configured) {
    return (
      <section className="nx-panel mt-4 p-5">
        <h2 className="text-sm font-semibold text-[var(--nx-text)]">Payment instructions</h2>
        <div className="mt-3 rounded-[10px] border border-[var(--nx-warning-border)] bg-[var(--nx-warning-muted)] px-3.5 py-3 text-[0.8125rem] leading-relaxed text-[var(--nx-warning)]">
          Transfer instructions are not yet available. Our team will send them to you at{" "}
          <span className="font-medium">{instructions.supportContact ?? "your email address"}</span>.
        </div>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--nx-text-muted)]">Amount due</dt>
            <dd className="tabular-nums text-[var(--nx-text)]">
              {amount.toFixed(2)} {currency}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--nx-text-muted)]">Method</dt>
            <dd className="text-[var(--nx-text)]">{methodLabel}</dd>
          </div>
        </dl>
      </section>
    );
  }

  return (
    <section className="nx-panel mt-4 overflow-hidden">
      <div className="border-b border-[var(--nx-border)] px-5 py-3">
        <h2 className="text-sm font-semibold text-[var(--nx-text)]">Payment instructions</h2>
        <p className="mt-0.5 text-xs text-[var(--nx-text-muted)]">
          Transfer {amount.toFixed(2)} {currency} using {methodLabel.toLowerCase()}.
        </p>
      </div>

      <dl className="divide-y divide-[var(--nx-border-subtle)] text-sm">
        <div className="flex justify-between gap-4 px-5 py-3">
          <dt className="text-[var(--nx-text-muted)]">Account holder</dt>
          <dd className="text-end font-medium text-[var(--nx-text)]">
            {instructions.accountHolder}
          </dd>
        </div>
        <div className="flex justify-between gap-4 px-5 py-3">
          <dt className="text-[var(--nx-text-muted)]">Bank</dt>
          <dd className="text-end font-medium text-[var(--nx-text)]">{instructions.bankName}</dd>
        </div>
        <div className="flex justify-between gap-4 px-5 py-3">
          <dt className="text-[var(--nx-text-muted)]">IBAN</dt>
          <dd dir="ltr" className="text-end font-mono text-[0.8125rem] font-medium text-[var(--nx-text)]">
            {instructions.iban}
          </dd>
        </div>
        <div className="flex justify-between gap-4 px-5 py-3">
          <dt className="text-[var(--nx-text-muted)]">Payment identifier</dt>
          <dd className="text-end font-medium text-[var(--nx-accent)]">
            {instructions.authorizedIdentifier}
          </dd>
        </div>
        <div className="flex justify-between gap-4 px-5 py-3">
          <dt className="text-[var(--nx-text-muted)]">Your order number</dt>
          <dd className="text-end font-mono text-[0.8125rem] font-medium text-[var(--nx-text)]">
            {reference}
          </dd>
        </div>
        {instructions.transferInstructions && (
          <div className="px-5 py-3">
            <dt className="text-[var(--nx-text-muted)]">Instructions</dt>
            <dd className="mt-1.5 whitespace-pre-line text-[0.8125rem] leading-relaxed text-[var(--nx-text-secondary)]">
              {instructions.transferInstructions}
            </dd>
          </div>
        )}
        {instructions.supportContact && (
          <div className="flex justify-between gap-4 px-5 py-3">
            <dt className="text-[var(--nx-text-muted)]">Support</dt>
            <dd className="text-end text-[var(--nx-text)]">{instructions.supportContact}</dd>
          </div>
        )}
      </dl>

      <div className="border-t border-[var(--nx-border)] bg-[var(--nx-surface-inset)] px-5 py-3">
        <p className="text-[0.6875rem] leading-relaxed text-[var(--nx-text-muted)]">
          Include the payment identifier in your transfer reference so we can match your payment.
          Your order stays unpaid until the transfer is received and verified — a receipt or
          screenshot on its own is not treated as proof of payment.
        </p>
      </div>
    </section>
  );
}
