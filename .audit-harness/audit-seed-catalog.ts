/**
 * An audit-local catalogue seeder.
 *
 * `prisma/seed-storefront.ts` cannot be used for the audit because it
 * imports the stale `@prisma/client` copy, which is a Postgres client and
 * refuses the SQLite URL. This script seeds the same catalogue shape into
 * the ISOLATED audit database so that the customer journey can be
 * exercised.
 *
 * It writes only to the database named by DATABASE_URL, which the audit
 * points at the isolated audit database.
 */

import { PrismaClient } from "../src/generated/prisma";

const prisma = new PrismaClient();

const PRODUCTS = [
  {
    sku: "JT-AUD-001",
    name: "Audit Test Product One",
    category: "audit",
    description: "A catalogue entry created only for the audit.",
    supplierCost: 60,
    sellingPrice: 100,
    productType: "subscription",
    inStock: true,
    deliveryInstructions: "Activated on delivery.",
    supplierReference: "JT-AUDIT-001",
    durationDays: 30,
    maxConcurrentSessions: 1,
  },
  {
    sku: "JT-AUD-002",
    name: "Audit Test Product Two",
    category: "audit",
    description: "A second catalogue entry created only for the audit.",
    supplierCost: 25,
    sellingPrice: 45,
    productType: "license",
    inStock: true,
    deliveryInstructions: "Activated on delivery.",
    supplierReference: "JT-AUDIT-002",
    durationDays: 30,
    maxConcurrentSessions: 1,
  },
];

async function main() {
  console.log(`DATABASE: ${process.env.DATABASE_URL ?? "(from .env)"}`);
  console.log("Seeding the audit catalogue...");

  const supplier = await prisma.supplier.upsert({
    where: { id: "default-supplier" },
    update: {},
    create: {
      id: "default-supplier",
      name: "JisTai Store",
      baseUrl: "https://wzyp.cn/shop/jistai",
    },
  });

  for (const item of PRODUCTS) {
    const product = await prisma.product.upsert({
      where: { supplierId_sku: { supplierId: supplier.id, sku: item.sku } },
      update: {
        name: item.name,
        unitPrice: item.supplierCost,
        description: item.description,
        category: item.category,
        durationDays: item.durationDays,
        maxConcurrentSessions: item.maxConcurrentSessions,
      },
      create: {
        supplierId: supplier.id,
        name: item.name,
        sku: item.sku,
        category: item.category,
        description: item.description,
        unitPrice: item.supplierCost,
        currency: "SAR",
        durationDays: item.durationDays,
        maxConcurrentSessions: item.maxConcurrentSessions,
        active: true,
      },
    });

    const slug = item.sku.toLowerCase().replace(/[^a-z0-9]+/g, "-");

    await prisma.storefrontProduct.upsert({
      where: { slug },
      update: { sellingPrice: item.sellingPrice, active: true },
      create: {
        productId: product.id,
        slug,
        title: item.name,
        shortDescription: item.description,
        description: item.description,
        imageUrl: null,
        category: item.category,
        sellingPrice: item.sellingPrice,
        currency: "SAR",
        productType: item.productType,
        inStock: item.inStock,
        deliveryInstructions: item.deliveryInstructions,
        supplierReference: item.supplierReference,
        active: true,
      },
    });

    console.log(`  ${item.name} — ${item.sellingPrice.toFixed(2)} SAR`);
  }

  console.log("Audit catalogue seeded.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
