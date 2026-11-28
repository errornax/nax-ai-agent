"use client";

import { forwardRef, useId, type SelectHTMLAttributes } from "react";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
  options: SelectOption[];
  placeholder?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hint, error, options, placeholder, className = "", id, ...props },
  ref,
) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const describedBy = error ? `${selectId}-error` : hint ? `${selectId}-hint` : undefined;

  return (
    <div className="flex w-full flex-col gap-1.5">
      {label && (
        <label htmlFor={selectId} className="text-[0.8125rem] font-medium text-[var(--nx-text-secondary)]">
          {label}
        </label>
      )}

      <div className="relative">
        <select
          ref={ref}
          id={selectId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={[
            "h-9.5 w-full appearance-none rounded-[10px] border bg-[var(--nx-surface-inset)] px-3 pe-9 text-sm",
            "text-[var(--nx-text)] transition-[border-color,box-shadow] duration-150",
            "focus:outline-none focus:border-[var(--nx-accent)] focus:shadow-[0_0_0_3px_var(--nx-ring)]",
            "disabled:cursor-not-allowed disabled:opacity-50",
            error
              ? "border-[var(--nx-error)]"
              : "border-[var(--nx-border-strong)] hover:border-[var(--nx-accent-border)]",
            className,
          ].join(" ")}
          {...props}
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>

        {/* Chevron is decorative; the native select handles keyboard input. */}
        <span
          className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-[var(--nx-text-muted)]"
          aria-hidden
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path
              d="M3 4.5 6 7.5 9 4.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </div>

      {error ? (
        <p id={`${selectId}-error`} role="alert" className="text-xs text-[var(--nx-error)]">
          {error}
        </p>
      ) : hint ? (
        <p id={`${selectId}-hint`} className="text-xs text-[var(--nx-text-muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
});
