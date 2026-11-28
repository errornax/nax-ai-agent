"use client";

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { motion, type HTMLMotionProps } from "framer-motion";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "subtle";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] hover:bg-[var(--nx-accent-hover)] active:bg-[var(--nx-accent-active)] shadow-[var(--nx-shadow-sm)]",
  secondary:
    "bg-[var(--nx-surface-elevated)] text-[var(--nx-text)] border border-[var(--nx-border-strong)] hover:bg-[var(--nx-surface-overlay)] hover:border-[var(--nx-accent-border)]",
  ghost:
    "text-[var(--nx-text-secondary)] hover:bg-[var(--nx-surface-elevated)] hover:text-[var(--nx-text)]",
  subtle:
    "bg-[var(--nx-accent-muted)] text-[var(--nx-accent)] hover:bg-[var(--nx-accent-muted)]/80 border border-[var(--nx-accent-border)]",
  danger:
    "bg-[var(--nx-error)] text-white hover:brightness-110 active:brightness-95 shadow-[var(--nx-shadow-sm)]",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[0.8125rem] gap-1.5 rounded-[8px]",
  md: "h-9.5 px-4 text-sm gap-2 rounded-[10px]",
  lg: "h-11 px-5 text-[0.9375rem] gap-2 rounded-[10px]",
  icon: "h-9.5 w-9.5 p-0 rounded-[10px]",
};

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  fullWidth?: boolean;
  children?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "secondary",
    size = "md",
    loading = false,
    leadingIcon,
    trailingIcon,
    fullWidth = false,
    className = "",
    children,
    disabled,
    ...props
  },
  ref,
) {
  return (
    <motion.button
      ref={ref}
      type="button"
      whileHover={disabled || loading ? undefined : { y: -1 }}
      whileTap={disabled || loading ? undefined : { y: 0, scale: 0.985 }}
      transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={[
        "inline-flex select-none items-center justify-center font-medium whitespace-nowrap",
        "transition-[background-color,border-color,color,opacity] duration-150",
        "disabled:pointer-events-none disabled:opacity-45",
        VARIANTS[variant],
        SIZES[size],
        fullWidth ? "w-full" : "",
        className,
      ].join(" ")}
      {...(props as HTMLMotionProps<"button">)}
    >
      {loading ? (
        <span
          className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden
        />
      ) : (
        leadingIcon
      )}
      {children}
      {!loading && trailingIcon}
    </motion.button>
  );
});
