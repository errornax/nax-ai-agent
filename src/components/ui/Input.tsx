"use client";

import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leadingIcon?: ReactNode;
  trailingSlot?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, error, leadingIcon, trailingSlot, className = "", id, ...props },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;

  return (
    <div className="flex w-full flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]">
          {label}
        </label>
      )}

      <div className="relative flex items-center">
        {leadingIcon && (
          <span
            className="pointer-events-none absolute start-3 text-[var(--nx-text-muted)]"
            aria-hidden
          >
            {leadingIcon}
          </span>
        )}

        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={[
            "h-9.5 w-full rounded-[10px] border bg-[var(--nx-surface-inset)] px-3 text-sm",
            "text-[var(--nx-text)] placeholder:text-[var(--nx-text-subtle)]",
            "transition-[border-color,box-shadow] duration-150",
            "focus:outline-none focus:border-[var(--nx-accent)] focus:shadow-[0_0_0_3px_var(--nx-ring)]",
            "disabled:cursor-not-allowed disabled:opacity-50",
            error
              ? "border-[var(--nx-error)]"
              : "border-[var(--nx-border-strong)] hover:border-[var(--nx-accent-border)]",
            leadingIcon ? "ps-9" : "",
            trailingSlot ? "pe-9" : "",
            className,
          ].join(" ")}
          {...props}
        />

        {trailingSlot && (
          <span className="absolute end-2 flex items-center text-[var(--nx-text-muted)]">
            {trailingSlot}
          </span>
        )}
      </div>

      {error ? (
        <p id={`${inputId}-error`} role="alert" className="text-xs text-[var(--nx-error)]">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="text-xs text-[var(--nx-text-muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
});
