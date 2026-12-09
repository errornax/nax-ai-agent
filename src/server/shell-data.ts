/**
 * Server-side data for the application shell.
 *
 * The shell (sidebar, top nav, global search, notification centre) is
 * rendered on the server so that first paint already contains real data.
 * Nothing here is fabricated: if the database is empty, the corresponding
 * collections are simply empty.
 */

import { prisma } from "@/lib/prisma";
import { formatDateTime, formatMoney } from "@/lib/i18n/format";
import { translate } from "@/lib/i18n/locale";
import { approvalStageLabel } from "@/lib/i18n/labels";
import { getRequestLocale } from "@/lib/i18n/request-locale";
import { logger } from "@/lib/logger";
import { getSession } from "@/modules/auth/session";
import type { NotificationItem } from "@/components/layout/NotificationCenter";
import type { SearchResult } from "@/components/layout/GlobalSearch";

export interface ShellData {
  notifications: NotificationItem[];
  searchResults: SearchResult[];
  account: { name: string; email: string; role: string } | null;
}

export async function getShellData(): Promise<ShellData> {
  try {
    const session = await getSession();
    const locale = await getRequestLocale();

    const [orders, customers, products, approvals] = await Promise.all([
      prisma.order.findMany({
        select: { id: true, reference: true, status: true, totalAmount: true, currency: true },
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
      prisma.customer.findMany({
        select: { id: true, name: true, email: true },
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
      prisma.product.findMany({
        select: { id: true, name: true, sku: true },
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
      prisma.approval.findMany({
        where: { status: "pending" },
        include: { order: { select: { reference: true } } },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
    ]);

    const searchResults: SearchResult[] = [
      ...orders.map((order) => ({
        id: order.id,
        type: "order" as const,
        title: order.reference,
        subtitle: `${order.status} · ${formatMoney(locale, order.totalAmount, order.currency)}`,
        href: `/orders?ref=${order.reference}`,
      })),
      ...customers.map((customer) => ({
        id: customer.id,
        type: "customer" as const,
        title: customer.name,
        subtitle: customer.email,
        href: `/customers?q=${encodeURIComponent(customer.email)}`,
      })),
      ...products.map((product) => ({
        id: product.id,
        type: "product" as const,
        title: product.name,
        subtitle: product.sku,
        href: `/products?q=${encodeURIComponent(product.sku)}`,
      })),
    ];

    const notifications: NotificationItem[] = approvals.map((approval) => ({
      id: approval.id,
      title: translate(locale, "shell.approvalPending", {
        stage: approvalStageLabel(locale, approval.stage),
      }),
      body: approval.order
        ? translate(locale, "shell.approvalBody", { reference: approval.order.reference })
        : undefined,
      tone: "warning" as const,
      timestamp: formatDateTime(locale, approval.createdAt),
      read: false,
    }));

    return {
      notifications,
      searchResults,
      account: session
        ? {
            name: session.name,
            email: session.email,
            role: session.role,
          }
        : null,
    };
  } catch (error) {
    // The shell must still render if the database is unavailable.
    logger.error("Failed to load shell data", { error: String(error) });
    return { notifications: [], searchResults: [], account: null };
  }
}
