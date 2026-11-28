"use client";

import {
  forwardRef,
  useEffect,
  useRef,
  type HTMLAttributes,
  type ReactNode,
  type TdHTMLAttributes,
  type ThHTMLAttributes,
} from "react";

export interface TableProps extends HTMLAttributes<HTMLTableElement> {
  children: ReactNode;
}

export function Table({ children, className = "", ...props }: TableProps) {
  return (
    <div className="nx-scroll w-full overflow-x-auto">
      <table
        className={`w-full border-collapse text-start text-sm ${className}`}
        {...props}
      >
        {children}
      </table>
    </div>
  );
}

export interface TableHeaderProps extends HTMLAttributes<HTMLTableSectionElement> {
  children: ReactNode;
}

export function TableHeader({ children, ...props }: TableHeaderProps) {
  return (
    <thead className="border-b border-[var(--nx-border)]" {...props}>
      {children}
    </thead>
  );
}

export function TableBody({ children, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody {...props}>{children}</tbody>
  );
}

export function TableRow({ children, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className="border-b border-[var(--nx-border-subtle)] transition-colors last:border-0 hover:bg-[var(--nx-surface-elevated)]"
      {...props}
    >
      {children}
    </tr>
  );
}

export interface TableHeadProps extends Omit<ThHTMLAttributes<HTMLTableCellElement>, "align"> {
  children?: ReactNode;
  align?: "start" | "center" | "end";
}

export function TableHead({ children, align = "start", className = "", ...props }: TableHeadProps) {
  const alignClass =
    align === "end" ? "text-end" : align === "center" ? "text-center" : "text-start";
  return (
    <th
      scope="col"
      className={`px-4 py-2.5 text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-[var(--nx-text-muted)] ${alignClass} ${className}`}
      {...props}
    >
      {children}
    </th>
  );
}

export interface TableCellProps extends Omit<TdHTMLAttributes<HTMLTableCellElement>, "align"> {
  align?: "start" | "center" | "end";
  /** Rendered as a subdued secondary line under the main content. */
  secondary?: ReactNode;
}

export const TableCell = forwardRef<HTMLTableCellElement, TableCellProps>(function TableCell(
  { children, align = "start", secondary, className = "", ...props },
  ref,
) {
  const alignClass =
    align === "end" ? "text-end" : align === "center" ? "text-center" : "text-start";
  return (
    <td ref={ref} className={`px-4 py-3 align-middle ${alignClass} ${className}`} {...props}>
      {children}
      {secondary ? (
        <span className="mt-0.5 block text-xs text-[var(--nx-text-muted)]">{secondary}</span>
      ) : null}
    </td>
  );
});
