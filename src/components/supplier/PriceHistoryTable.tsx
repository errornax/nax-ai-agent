import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";

interface SnapshotRow {
  id: string;
  externalProductId: string;
  productName: string;
  price: number;
  currency: string;
  stockStatus: string;
  source: string;
  checkedAt: string;
  checkedBy: string;
}

/**
 * The price and availability history.
 *
 * Every row is a capture that an operator actually made. The last recorded
 * price is the current known price.
 */
export function PriceHistoryTable({ snapshots }: { snapshots: SnapshotRow[] }) {
  if (snapshots.length === 0) {
    return (
      <section className="nx-panel">
        <EmptyState
          title="No captures recorded"
          description="Record what you see on the supplier storefront to build the price history."
        />
      </section>
    );
  }

  return (
    <section className="nx-panel overflow-hidden">
      <div className="border-b border-[var(--nx-border)] px-4 py-3">
        <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
          Catalogue captures
        </h2>
        <p className="mt-0.5 text-[0.6875rem] text-[var(--nx-text-subtle)]">
          Each row is what an operator saw on the storefront, with the time it was seen.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-[0.8125rem]">
          <thead>
            <tr className="border-b border-[var(--nx-border)] text-xs text-[var(--nx-text-muted)]">
              <th className="px-4 py-2.5 text-start font-medium">Product</th>
              <th className="px-4 py-2.5 text-start font-medium">Supplier ID</th>
              <th className="px-4 py-2.5 text-end font-medium">Price</th>
              <th className="px-4 py-2.5 text-start font-medium">Stock</th>
              <th className="px-4 py-2.5 text-start font-medium">Source</th>
              <th className="px-4 py-2.5 text-start font-medium">Checked</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--nx-border-subtle)]">
            {snapshots.map((snapshot) => (
              <tr key={snapshot.id}>
                <td className="px-4 py-2.5 text-[var(--nx-text)]">{snapshot.productName}</td>
                <td className="px-4 py-2.5 font-mono text-[0.75rem] text-[var(--nx-text-muted)]">
                  {snapshot.externalProductId}
                </td>
                <td className="px-4 py-2.5 text-end tabular-nums text-[var(--nx-text)]">
                  {snapshot.price.toFixed(2)} {snapshot.currency}
                </td>
                <td className="px-4 py-2.5">
                  <StatusBadge
                    tone={
                      snapshot.stockStatus === "in_stock"
                        ? "success"
                        : snapshot.stockStatus === "out_of_stock"
                          ? "error"
                          : "neutral"
                    }
                    dot
                  >
                    {snapshot.stockStatus.replace(/_/g, " ")}
                  </StatusBadge>
                </td>
                <td className="px-4 py-2.5 text-[var(--nx-text-muted)]">
                  {snapshot.source.replace(/_/g, " ")}
                </td>
                <td className="px-4 py-2.5">
                  <span className="block text-[var(--nx-text-secondary)]">
                    {new Date(snapshot.checkedAt).toLocaleString()}
                  </span>
                  <span className="mt-0.5 block text-[0.6875rem] text-[var(--nx-text-subtle)]">
                    by {snapshot.checkedBy}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
