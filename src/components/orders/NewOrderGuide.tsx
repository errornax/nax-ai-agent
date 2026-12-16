"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/Button";

interface NewOrderGuideProps {
  title: string;
  intro: string;
  buttonLabel: string;
  closeLabel: string;
  startLabel: string;
  storefrontHref: string;
  steps: { title: string; body: string }[];
}

export function NewOrderGuide(props: NewOrderGuideProps) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  function openGuide() {
    setOpen(true);
    requestAnimationFrame(() => dialogRef.current?.showModal());
  }

  function closeGuide() {
    dialogRef.current?.close();
    setOpen(false);
  }

  return (
    <>
      <Button variant="primary" leadingIcon={<span aria-hidden>＋</span>} onClick={openGuide}>
        {props.buttonLabel}
      </Button>
      {open && (
        <dialog
          ref={dialogRef}
          aria-labelledby="new-order-guide-title"
          onClose={() => setOpen(false)}
          className="fixed inset-0 m-auto max-h-[min(90dvh,48rem)] w-[min(92vw,40rem)] overflow-y-auto rounded-2xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] p-0 text-[var(--nx-text)] shadow-[var(--nx-shadow-lg)] backdrop:bg-black/65"
        >
          <div className="p-5 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="nx-eyebrow">NAX · {props.buttonLabel}</p>
                <h2 id="new-order-guide-title" className="mt-2 text-xl font-semibold tracking-tight">
                  {props.title}
                </h2>
                <p className="mt-2 text-sm leading-6 text-[var(--nx-text-muted)]">{props.intro}</p>
              </div>
              <button
                type="button"
                onClick={closeGuide}
                aria-label={props.closeLabel}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--nx-border)] text-lg text-[var(--nx-text-muted)] hover:bg-[var(--nx-surface-elevated)]"
              >
                ×
              </button>
            </div>

            <ol className="mt-6 space-y-3">
              {props.steps.map((step, index) => (
                <li key={step.title} className="flex gap-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg-subtle)] p-3.5">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[var(--nx-accent-muted)] text-xs font-semibold text-[var(--nx-accent)]">
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="text-sm font-medium">{step.title}</h3>
                    <p className="mt-1 text-xs leading-5 text-[var(--nx-text-muted)]">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <Button onClick={closeGuide}>{props.closeLabel}</Button>
              <Link
                href={props.storefrontHref}
                className="inline-flex h-9.5 items-center justify-center gap-2 rounded-[10px] bg-[var(--nx-accent)] px-4 text-sm font-medium text-[var(--nx-accent-fg)] shadow-[var(--nx-shadow-sm)] transition hover:bg-[var(--nx-accent-hover)]"
              >
                {props.startLabel}<span aria-hidden>↗</span>
              </Link>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
