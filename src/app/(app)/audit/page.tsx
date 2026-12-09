import { prisma } from "@/lib/prisma";
import { employeeDisplayName } from "@/lib/employees/display-name";
import { formatDateTime } from "@/lib/i18n/format";
import { getCopy } from "@/lib/i18n/copy";
import { requireSession } from "@/modules/auth/guards";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  // Every page in this group requires a valid administrator session.
  await requireSession();
  const { locale, t } = await getCopy();

  const entries = await prisma.auditLog.findMany({
    include: {
      actor: { select: { name: true, role: true } },
      order: { select: { reference: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return (
    <div>
      <PageHeader
        title={t("audit.title")}
        description={t("audit.subtitle")}
        breadcrumbs={[{ label: t("nav.audit") }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {entries.length} entries
          </span>
        }
      />

      <section className="nx-panel overflow-hidden">
        {entries.length === 0 ? (
          <EmptyState
            title={t("audit.empty.title")}
            description={t("audit.empty.description")}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("audit.action")}</TableHead>
                <TableHead>{t("audit.entity")}</TableHead>
                <TableHead>{t("audit.actor")}</TableHead>
                <TableHead>{t("audit.order")}</TableHead>
                <TableHead>{t("common.detail")}</TableHead>
                <TableHead align="end">{t("audit.when")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell>
                    <span className="font-mono text-[0.75rem] text-[var(--nx-accent)]">
                      {entry.action}
                    </span>
                  </TableCell>
                  <TableCell secondary={entry.entityId}>{entry.entityType}</TableCell>
                  <TableCell>
                    {entry.actor
                      ? employeeDisplayName(entry.actor.role, locale, entry.actor.name)
                      : "System"}
                  </TableCell>
                  <TableCell>
                    <span className="font-mono text-xs text-[var(--nx-text-secondary)]">
                      {entry.order?.reference ?? "—"}
                    </span>
                  </TableCell>
                  <TableCell>
                    <code className="block max-w-xs truncate text-[0.6875rem] text-[var(--nx-text-muted)]">
                      {entry.detail}
                    </code>
                  </TableCell>
                  <TableCell align="end" className="whitespace-nowrap text-[var(--nx-text-muted)]">
                    {formatDateTime(locale, entry.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
