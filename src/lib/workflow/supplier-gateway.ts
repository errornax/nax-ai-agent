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
