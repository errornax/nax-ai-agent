import { prisma } from "@/lib/prisma";
import { requireSession } from "@/modules/auth/guards";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";
import { CustomerSearch } from "@/components/customers/CustomerSearch";
import type { BadgeTone } from "@/components/ui/StatusBadge";

export const dynamic = "force-dynamic";

interface CustomersPageProps {
  searchParams: Promise<{ q?: string; status?: string }>;
}

function customerTone(status: string): BadgeTone {
  if (status === "active") return "success";
  if (status === "blocked") return "error";
  return "neutral";
}

export default async function CustomersPage({ searchParams }: CustomersPageProps) {
  await requireSession();

  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const status = params.status?.trim() ?? "";

  const customers = await prisma.customer.findMany({
    include: {
      orders: {
        select: { totalAmount: true, currency: true, status: true },
      },
    },
    where: {
      ...(query
        ? {
            OR: [
              { name: { contains: query } },
              { email: { contains: query } },
              { phone: { contains: query } },
            ],
          }
        : {}),
      ...(status ? { status } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  const rows = customers.map((customer) => {
    // Total spending counts only orders that reached a paid state, so a
    // pending or cancelled order does not inflate the figure.
    const paidStatuses = ["PAYMENT_VERIFIED", "PAYMENT_APPROVED", "SUPPLIER_CHECKING", "PRODUCT_AVAILABLE", "PURCHASE_PREPARATION", "AWAITING_PURCHASE_APPROVAL", "PURCHASE_APPROVED", "PURCHASE_COMPLETED", "QUALITY_CHECK", "QUALITY_APPROVED", "DELIVERY_AUTHORIZED", "DELIVERY_IN_PROGRESS", "DELIVERED", "COMPLETED"];
    const totalSpending = customer.orders
      .filter((order) => paidStatuses.includes(order.status))
      .reduce((sum, order) => sum + order.totalAmount, 0);

    return {
      id: customer.id,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      status: customer.status,
      orderCount: customer.orders.length,
      totalSpending,
      currency: customer.orders[0]?.currency ?? "SAR",
      createdAt: customer.createdAt,
    };
  });

  return (
    <div>
      <PageHeader
        title="Customers"
        description="Customer profiles, order history and lifetime spend."
        breadcrumbs={[{ label: "Customers" }]}
        actions={
          <span className="nexus-badge text-[var(--nx-text-muted)]">
            {rows.length} customer{rows.length === 1 ? "" : "s"}
          </span>
        }
      />

      <div className="mb-4">
        <CustomerSearch />
      </div>

      <section className="nx-panel overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            title="No customers found"
            description={
              query
                ? "No customer matches that search."
                : "Customers appear here once they place an order."
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Status</TableHead>
                <TableHead align="center">Orders</TableHead>
                <TableHead align="end">Total spend</TableHead>
                <TableHead align="end">Registered</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((customer) => (
                <TableRow key={customer.id}>
                  <TableCell secondary={customer.email}>
                    <a
                      href={`/customers/${customer.id}`}
                      className="font-medium text-[var(--nx-text)] transition hover:text-[var(--nx-accent)]"
                    >
                      {customer.name}
                    </a>
                    {customer.phone && (
                      <span className="mt-0.5 block text-xs text-[var(--nx-text-subtle)]">
                        {customer.phone}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <StatusBadge tone={customerTone(customer.status)} dot>
                      {customer.status}
                    </StatusBadge>
                  </TableCell>
                  <TableCell align="center" className="tabular-nums">
                    {customer.orderCount}
                  </TableCell>
                  <TableCell align="end" className="tabular-nums">
                    {customer.totalSpending.toFixed(2)} {customer.currency}
                  </TableCell>
                  <TableCell align="end" className="whitespace-nowrap text-[var(--nx-text-muted)]">
                    {new Date(customer.createdAt).toLocaleDateString()}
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
