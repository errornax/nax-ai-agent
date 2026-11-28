import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "error" | "info";

const TONES: Record<BadgeTone, string> = {
  neutral:
    "bg-[var(--nx-surface-elevated)] text-[var(--nx-text-secondary)] border-[var(--nx-border-strong)]",
  accent: "bg-[var(--nx-accent-muted)] text-[var(--nx-accent)] border-[var(--nx-accent-border)]",
  success:
    "bg-[var(--nx-success-muted)] text-[var(--nx-success)] border-[var(--nx-success-border)]",
  warning:
    "bg-[var(--nx-warning-muted)] text-[var(--nx-warning)] border-[var(--nx-warning-border)]",
  error: "bg-[var(--nx-error-muted)] text-[var(--nx-error)] border-[var(--nx-error-border)]",
  info: "bg-[var(--nx-info-muted)] text-[var(--nx-info)] border-[var(--nx-info-border)]",
};

export interface StatusBadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  /** Shows a small leading dot — useful for live status. */
  dot?: boolean;
  className?: string;
}

export function StatusBadge({ tone = "neutral", children, dot = false, className = "" }: StatusBadgeProps) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border px-2.5 py-0.5",
        "text-[0.75rem] font-medium leading-5 whitespace-nowrap",
        TONES[tone],
        className,
      ].join(" ")}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}
