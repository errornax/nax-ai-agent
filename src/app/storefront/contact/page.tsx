import { getPaymentInstructions } from "@/modules/payments/instructions";
import { appConfig } from "@/config";
import { ContactForm } from "@/components/storefront/ContactForm";

export const dynamic = "force-dynamic";

export default async function ContactPage() {
  const instructions = await getPaymentInstructions();

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--nx-text)]">
          Contact &amp; support
        </h1>
        <p className="mt-1.5 text-sm text-[var(--nx-text-muted)]">
          Questions about an order, a payment or a product — we will help.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <ContactForm />

        <aside className="space-y-4">
          <section className="nx-panel p-5">
            <h2 className="text-sm font-semibold text-[var(--nx-text)]">Support contact</h2>
            <dl className="mt-3 space-y-3 text-sm">
              <div>
                <dt className="text-[var(--nx-text-muted)]">Email</dt>
                <dd className="mt-0.5 break-all font-mono text-xs text-[var(--nx-text)]">
                  {instructions.supportContact ?? appConfig.administratorEmail}
                </dd>
              </div>
            </dl>
          </section>

          <section className="nx-panel p-5">
            <h2 className="text-sm font-semibold text-[var(--nx-text)]">Common questions</h2>

            <dl className="mt-3 space-y-4 text-[0.8125rem] leading-relaxed">
              <div>
                <dt className="font-medium text-[var(--nx-text)]">
                  How do I pay for my order?
                </dt>
                <dd className="mt-1 text-[var(--nx-text-muted)]">
                  By bank transfer. The exact instructions, including the amount and the payment
                  identifier to use, are shown on your order confirmation page.
                </dd>
              </div>

              <div>
                <dt className="font-medium text-[var(--nx-text)]">
                  My order still says unpaid.
                </dt>
                <dd className="mt-1 text-[var(--nx-text-muted)]">
                  A transfer takes time to appear on our bank records. Once it does, it is matched
                  and verified by a finance operator, and an administrator confirms it. Your order
                  updates automatically once that is done.
                </dd>
              </div>

              <div>
                <dt className="font-medium text-[var(--nx-text)]">Do I need an account?</dt>
                <dd className="mt-1 text-[var(--nx-text-muted)]">
                  No. You can check out with just your name and email, and track your order with
                  the order number and tracking reference from your confirmation.
                </dd>
              </div>

              <div>
                <dt className="font-medium text-[var(--nx-text)]">
                  Can I change or cancel my order?
                </dt>
                <dd className="mt-1 text-[var(--nx-text-muted)]">
                  Contact support with your order number. Once payment has been verified and
                  delivery authorised, changes may not be possible.
                </dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}
