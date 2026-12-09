"use client";

import { PageHeader } from "@/components/layout/PageHeader";
import { useTranslation } from "@/components/providers/I18nProvider";
import { useFormat } from "@/components/providers/useFormat";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";
import { EmptyState } from "@/components/ui/EmptyState";
import type { EmployeeRow, OrderRow, ActivityRow, StatCardData } from "@/components/overview/types";

/**
 * The overview page body. It is a client component because the card grid and
 * the locale switch both depend on client state; all data comes from the
 * server as props.
 */
export function OverviewClient({
  stats,
  employees,
  orders,
  activity,
}: {
  stats: StatCardData[];
  employees: EmployeeRow[];
  orders: OrderRow[];
  activity: ActivityRow[];
}) {
  const t = useTranslation();
  const format = useFormat();

  return (
    <div>
      <PageHeader
        title={t("page.title")}
        description={t("page.subtitle")}
        breadcrumbs={[{ label: t("page.breadcrumb") }]}
      />

      {/* Metric strip */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="nx-panel p-4">
            <p className="nx-eyebrow">{stat.label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-[var(--nx-text)]">
              {stat.value}
            </p>
            {stat.hint && (
              <p className="mt-1 text-xs text-[var(--nx-text-muted)]">{stat.hint}</p>
            )}
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
        {/* Orders */}
        <section className="nx-panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--nx-border)] px-4 py-3">
            <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
              {t("orders.title")}
            </h2>
            <span className="text-xs text-[var(--nx-text-muted)]">{orders.length}</span>
          </div>

          {orders.length === 0 ? (
            <EmptyState
              title={t("orders.empty.title")}
              description={t("orders.empty.description")}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("orders.reference")}</TableHead>
                  <TableHead>{t("orders.customer")}</TableHead>
                  <TableHead>{t("orders.status")}</TableHead>
                  <TableHead align="end">{t("orders.total")}</TableHead>
                  <TableHead align="end">{t("orders.created")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell>
                      <span className="font-mono text-[0.8125rem] text-[var(--nx-accent)]">
                        {order.reference}
                      </span>
                    </TableCell>
                    <TableCell secondary={order.customerEmail}>{order.customerName}</TableCell>
                    <TableCell>
                      <StatusBadge tone={order.statusTone}>{order.status}</StatusBadge>
                    </TableCell>
                    <TableCell align="end" className="tabular-nums">
                      {format.money(order.totalAmount, order.currency)}
                    </TableCell>
                    <TableCell align="end" className="text-[var(--nx-text-muted)]">
                      {order.createdAt}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>

        {/* Employees + activity */}
        <div className="space-y-4">
          <section className="nx-panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--nx-border)] px-4 py-3">
              <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
                {t("employees.title")}
              </h2>
              <span className="text-xs text-[var(--nx-text-muted)]">{employees.length}</span>
            </div>

            {employees.length === 0 ? (
              <EmptyState
                title={t("employees.empty.title")}
                description={t("employees.empty.description")}
              />
            ) : (
              <ul className="divide-y divide-[var(--nx-border-subtle)]">
                {employees.map((employee) => (
                  <li
                    key={employee.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[0.8125rem] text-[var(--nx-text)]">
                        {employee.name}
                      </p>
                      <p className="truncate text-xs text-[var(--nx-text-muted)]">
                        {employee.title}
                      </p>
                    </div>
                    <StatusBadge tone={employee.statusTone} dot>
                      {employee.statusLabel}
                    </StatusBadge>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="nx-panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--nx-border)] px-4 py-3">
              <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
                {t("audit.title")}
              </h2>
            </div>

            {activity.length === 0 ? (
              <EmptyState
                title={t("audit.empty.title")}
                description={t("audit.empty.description")}
              />
            ) : (
              <ul className="divide-y divide-[var(--nx-border-subtle)]">
                {activity.map((entry) => (
                  <li key={entry.id} className="px-4 py-2.5">
                    <p className="font-mono text-[0.75rem] text-[var(--nx-accent)]">
                      {entry.action}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--nx-text-muted)]">
                      {entry.actorName ?? t("common.system")} · {entry.createdAt}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
