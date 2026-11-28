/**
 * Storefront catalogue queries.
 *
 * IMPORTANT: every query in this module selects an explicit column list.
 * `Product.unitPrice` (the supplier cost) is never included in any
 * customer-facing result, so it cannot leak through an accidental
 * `include`/`select: true` elsewhere.
 */

import { prisma } from "@/lib/prisma";

/** The only product fields a customer is allowed to see. */
export const PUBLIC_PRODUCT_SELECT = {
  id: true,
  productId: true,
  slug: true,
  title: true,
  shortDescription: true,
  description: true,
  imageUrl: true,
  category: true,
  sellingPrice: true,
  currency: true,
  productType: true,
  inStock: true,
  deliveryInstructions: true,
  supplierReference: true,
  active: true,
} as const;

export type PublicProduct = {
  id: string;
  /** The id of the underlying supplier `Product` row. */
  productId: string;
  slug: string;
  title: string;
  shortDescription: string | null;
  description: string | null;
  imageUrl: string | null;
  category: string;
  sellingPrice: number;
  currency: string;
  productType: string;
  inStock: boolean;
  deliveryInstructions: string | null;
  supplierReference: string | null;
  active: boolean;
};

export interface CatalogFilters {
  category?: string;
  query?: string;
  page?: number;
  pageSize?: number;
  inStockOnly?: boolean;
}

export interface CatalogResult {
  items: PublicProduct[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  categories: string[];
}

/** List the active catalogue, optionally filtered by category and search. */
export async function getCatalog(filters: CatalogFilters = {}): Promise<CatalogResult> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(48, Math.max(1, filters.pageSize ?? 12));
  const query = filters.query?.trim() ?? "";

  const where = {
    active: true,
    ...(filters.category ? { category: filters.category } : {}),
    ...(filters.inStockOnly ? { inStock: true } : {}),
    ...(query
      ? {
          OR: [
            { title: { contains: query } },
            { shortDescription: { contains: query } },
            { description: { contains: query } },
            { supplierReference: { contains: query } },
          ],
        }
      : {}),
  };

  const [items, total, categoryRows] = await Promise.all([
    prisma.storefrontProduct.findMany({
      where,
      select: PUBLIC_PRODUCT_SELECT,
      orderBy: { title: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.storefrontProduct.count({ where }),
    prisma.storefrontProduct.findMany({
      where: { active: true },
      select: { category: true },
      distinct: ["category"],
      orderBy: { category: "asc" },
    }),
  ]);

  return {
    items,
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
    categories: categoryRows.map((row) => row.category),
  };
}

/** Fetch a single catalogue item by its slug. */
export async function getProductBySlug(slug: string): Promise<PublicProduct | null> {
  const item = await prisma.storefrontProduct.findFirst({
    where: { slug, active: true },
    select: PUBLIC_PRODUCT_SELECT,
  });

  return item;
}

/** Fetch a single catalogue item by id. */
export async function getProductById(id: string): Promise<PublicProduct | null> {
  const item = await prisma.storefrontProduct.findFirst({
    where: { id, active: true },
    select: PUBLIC_PRODUCT_SELECT,
  });

  return item;
}

/** Related items in the same category, excluding the given product. */
export async function getRelatedProducts(
  productId: string,
  category: string,
  limit = 4,
): Promise<PublicProduct[]> {
  return prisma.storefrontProduct.findMany({
    where: { active: true, category, id: { not: productId } },
    select: PUBLIC_PRODUCT_SELECT,
    orderBy: { title: "asc" },
    take: limit,
  });
}
