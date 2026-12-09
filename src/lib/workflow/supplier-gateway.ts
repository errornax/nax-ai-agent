/**
 * Supplier integration interface.
 *
 * The supplier storefront lives at https://wzyp.cn/shop/jistai.
 *
 * No purchase may ever be executed during development (absolute rule 6), so
 * this module defines a *seam* rather than performing real checkout. The
 * concrete implementation is intentionally not wired up yet; when it is, it
 * must go through `SupplierGateway` so that the "dry run" mode below keeps
 * real orders from being placed by accident.
 */

import { isProduction, shouldExecuteRealSupplierPurchases } from "@/lib/environment";

export const DEFAULT_SUPPLIER_BASE_URL = "https://wzyp.cn/shop/jistai";

export interface SupplierProduct {
  sku: string;
  name: string;
  price: number;
  currency: string;
  inStock: boolean;
  sourceUrl: string;
}

export interface PurchaseRequest {
  orderId: string;
  supplierId: string;
  sku: string;
  quantity: number;
  amount: number;
  currency: string;
}

export interface PurchaseReceipt {
  externalReference: string;
  executedAt: Date;
  raw: unknown;
}

/**
 * Implementations must be explicit about whether they touch the real supplier.
 * `mode: "live"` is the only value that may perform a real purchase.
 *
 * CRITICAL: Even with mode="live", purchases are ONLY executed in Production environment.
 * Preview/Development environments always use dry-run mode regardless of configuration.
 */
export interface SupplierGateway {
  readonly supplierId: string;
  readonly mode: "dry_run" | "live";
  listProducts(query?: string): Promise<SupplierProduct[]>;
  verifyProduct(sku: string): Promise<SupplierProduct | null>;
  retrieveActivationCode(sku: string, orderId: string): Promise<string>;
  purchase(request: PurchaseRequest): Promise<PurchaseReceipt>;
}

/**
 * The default gateway used during development. It never contacts the supplier
 * and never performs a purchase. Code retrieval returns nothing rather than
 * an invented code (absolute rule 10).
 */
export class DryRunSupplierGateway implements SupplierGateway {
  readonly mode = "dry_run" as const;
  private readonly baseUrl: string;

  constructor(
    readonly supplierId: string,
    baseUrl: string = DEFAULT_SUPPLIER_BASE_URL,
  ) {
    this.baseUrl = baseUrl;
  }

  get storeUrl(): string {
    return this.baseUrl;
  }

  async listProducts(): Promise<SupplierProduct[]> {
    return [];
  }

  async verifyProduct(): Promise<SupplierProduct | null> {
    return null;
  }

  async retrieveActivationCode(): Promise<string> {
    throw new Error(
      "Activation codes cannot be retrieved in dry-run mode. " +
        "A code must come from a real supplier fulfilment and must never be invented.",
    );
  }

  async purchase(): Promise<PurchaseReceipt> {
    throw new Error(
      "Purchases are disabled in dry-run mode. Real purchases require a live gateway and explicit approval.",
    );
  }
}

/**
 * Factory function to create the appropriate gateway based on environment.
 * In Preview/Development, ALWAYS returns DryRunSupplierGateway regardless of configuration.
 * In Production with valid credentials, can return a Live gateway.
 */
export function createSupplierGateway(supplierId: string, config?: {
  baseUrl?: string;
  mode?: "dry_run" | "live";
  apiKey?: string;
}): SupplierGateway {
  // Hard guard: Never execute real purchases outside Production
  if (!shouldExecuteRealSupplierPurchases()) {
    return new DryRunSupplierGateway(supplierId, config?.baseUrl);
  }

  // In Production, check if live mode is explicitly configured
  if (config?.mode === "live" && config.apiKey) {
    // TODO: Implement LiveSupplierGateway when real supplier integration is available
    // For now, fall back to dry-run with a clear message
    console.warn("Live supplier gateway requested but not yet implemented. Falling back to dry-run.");
    return new DryRunSupplierGateway(supplierId, config?.baseUrl);
  }

  return new DryRunSupplierGateway(supplierId, config?.baseUrl);
}

/**
 * Helper to check if a gateway is in live mode and environment allows it.
 */
export function isGatewayLive(gateway: SupplierGateway): boolean {
  return gateway.mode === "live" && isProduction();
}
