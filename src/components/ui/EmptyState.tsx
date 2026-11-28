import type { ReactNode } from "react";

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/**
 * Empty state for panels with no data. Deliberately restrained — no heavy
 * illustration, just clear hierarchy.
 */
export function EmptyState({ title, description, icon, action, className = "" }: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 px-6 py-14 text-center ${className}`}
    >
      {icon && (
        <span
          className="grid h-11 w-11 place-items-center rounded-[12px] border border-[var(--nx-border)] bg-[var(--nx-surface-elevated)] text-[var(--nx-text-muted)]"
          aria-hidden
        >
          {icon}
        </span>
      )}

      <div className="space-y-1">
        <p className="text-sm font-medium text-[var(--nx-text)]">{title}</p>
        {description && (
          <p className="mx-auto max-w-sm text-[0.8125rem] leading-relaxed text-[var(--nx-text-muted)]">
            {description}
          </p>
        )}
      </div>

      {action}
    </div>
  );
}
