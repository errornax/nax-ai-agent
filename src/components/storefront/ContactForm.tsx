"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useStorefrontFetch } from "./useStorefrontFetch";

export function ContactForm() {
  const { push } = useToast();
  const storefrontFetch = useStorefrontFetch();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);

    try {
      const response = await storefrontFetch("/api/storefront/support", {
        method: "POST",
        body: JSON.stringify({ name, email, orderNumber, message }),
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        push({
          tone: "error",
          title: "Could not send your message",
          description: payload.error ?? "Please try again.",
        });
        setSubmitting(false);
        return;
      }

      setSent(true);
      setName("");
      setEmail("");
      setOrderNumber("");
      setMessage("");
    } catch {
      push({
        tone: "error",
        title: "Could not reach the server",
        description: "Check your connection and try again.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <div className="nx-panel px-6 py-14 text-center">
        <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-[var(--nx-success-muted)] text-[var(--nx-success)]">
          <svg width="20" height="20" viewBox="0 0 16 16" fill="none" aria-hidden>
            <path
              d="m3.5 8.5 3 3 6-6.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <p className="mt-4 text-sm font-medium text-[var(--nx-text)]">Message received</p>
        <p className="mx-auto mt-1.5 max-w-sm text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
          Our support team will reply to your email address. If your question is about an order,
          include the order number so we can find it quickly.
        </p>
        <Button variant="ghost" className="mt-5" onClick={() => setSent(false)}>
          Send another message
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="nx-panel space-y-4 p-5" noValidate>
      <h2 className="text-sm font-semibold text-[var(--nx-text)]">Send a message</h2>

      <Input
        label="Your name"
        required
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Your full name"
        autoComplete="name"
      />

      <Input
        type="email"
        label="Your email"
        required
        dir="ltr"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder="you@example.com"
        autoComplete="email"
      />

      <Input
        label="Order number (optional)"
        dir="ltr"
        value={orderNumber}
        onChange={(event) => setOrderNumber(event.target.value)}
        placeholder="NX-2026-000001"
        hint="Include it if your message is about a specific order."
      />

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="support-message"
          className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]"
        >
          Message
        </label>
        <textarea
          id="support-message"
          rows={6}
          required
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="How can we help?"
          className="w-full rounded-[10px] border border-[var(--nx-border-strong)] bg-[var(--nx-surface-inset)] px-3 py-2 text-sm text-[var(--nx-text)] placeholder:text-[var(--nx-text-subtle)] transition-[border-color,box-shadow] focus:border-[var(--nx-accent)] focus:outline-none focus:shadow-[0_0_0_3px_var(--nx-ring)]"
        />
      </div>

      <Button type="submit" variant="primary" fullWidth loading={submitting}>
        Send message
      </Button>
    </form>
  );
}
