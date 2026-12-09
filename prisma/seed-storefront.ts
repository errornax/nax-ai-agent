/**
 * Storefront seed data.
 *
 * Creates the supplier-side `Product` rows and their customer-facing
 * `StorefrontProduct` projections.
 *
 * The selling price is deliberately different from the supplier cost — the
 * cost is what NEXUS pays and must never be shown to a customer. The
 * storefront queries only ever select the selling price.
 */

import { PrismaClient } from "../src/generated/prisma";
import { DEFAULT_SUPPLIER_BASE_URL } from "../src/lib/workflow/supplier-gateway";

const prisma = new PrismaClient();

interface SeedProduct {
  name: string;
  sku: string;
  category: string;
  description: string;
  shortDescription: string;
  /** What NEXUS pays the supplier. Never customer-visible. */
  supplierCost: number;
  /** What the customer pays. */
  sellingPrice: number;
  productType: "instant" | "manual" | "scheduled";
  inStock: boolean;
  deliveryInstructions: string;
  supplierReference: string;
  /** Compile compatibility for this unused legacy seed. Not a NAX package. */
  durationDays: number;
  maxConcurrentSessions: number;
}

const PRODUCTS: SeedProduct[] = [
  {
    name: "NEXUS AI — Productivity Suite (1 Year)",
    sku: "NEX-PROD-001",
    category: "Software",
    description:
      "A one-year subscription to the NEXUS AI productivity suite. Includes the desktop and mobile clients, priority support and all product updates released during the term.\n\nActivation details are delivered to your email address once your order has been approved.",
    shortDescription: "One-year subscription to the full NEXUS AI productivity suite.",
    supplierCost: 148.0,
    sellingPrice: 249.0,
    productType: "instant",
    inStock: true,
    deliveryInstructions:
      "Your activation key is delivered by email as soon as the order is approved. Keep your order number for support.",
    supplierReference: "JT-PROD-001",
    durationDays: 365,
    maxConcurrentSessions: 1,
  },
  {
    name: "NEXUS AI — Team Workspace (5 Seats)",
    sku: "NEX-TEAM-005",
    category: "Software",
    description:
      "Five seats of the NEXUS AI team workspace with shared projects, activity history and priority support for the whole team.",
    shortDescription: "Five seats of the NEXUS AI team workspace.",
    supplierCost: 320.0,
    sellingPrice: 499.0,
    productType: "manual",
    inStock: true,
    deliveryInstructions:
      "Our team will contact you by email to allocate the seats and set up your workspace.",
    supplierReference: "JT-TEAM-005",
    durationDays: 365,
    maxConcurrentSessions: 5,
  },
  {
    name: "NEXUS AI — API Access Bundle (10,000 Calls)",
    sku: "NEX-API-10K",
    category: "Developer Tools",
    description:
      "Ten thousand calls against the NEXUS AI API with rate limiting, usage reporting and email support.",
    shortDescription: "Ten thousand API calls with usage reporting.",
    supplierCost: 89.0,
    sellingPrice: 159.0,
    productType: "instant",
    inStock: true,
    deliveryInstructions:
      "Your API key and credentials are delivered by email once the order is approved.",
    supplierReference: "JT-API-10K",
    durationDays: 365,
    maxConcurrentSessions: 1,
  },
  {
    name: "NEXUS AI — Analytics Add-on (Annual)",
    sku: "NEX-ANL-001",
    category: "Add-ons",
    description:
      "Adds advanced analytics, custom dashboards and scheduled exports to an existing NEXUS AI subscription.",
    shortDescription: "Advanced analytics and custom dashboards for one year.",
    supplierCost: 64.0,
    sellingPrice: 119.0,
    productType: "scheduled",
    inStock: false,
    deliveryInstructions:
      "Add-ons are activated at the start of your next billing cycle after approval.",
    supplierReference: "JT-ANL-001",
    durationDays: 365,
    maxConcurrentSessions: 1,
  },
];

async function main() {
  console.log("Seeding storefront catalogue...");

  const supplier = await prisma.supplier.upsert({
    where: { id: "default-supplier" },
    update: { baseUrl: DEFAULT_SUPPLIER_BASE_URL },
    create: {
      id: "default-supplier",
      name: "JisTai Store",
      baseUrl: DEFAULT_SUPPLIER_BASE_URL,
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
      update: {
        title: item.name,
        shortDescription: item.shortDescription,
        description: item.description,
        imageUrl: null,
        category: item.category,
        sellingPrice: item.sellingPrice,
        productType: item.productType,
        inStock: item.inStock,
        deliveryInstructions: item.deliveryInstructions,
        supplierReference: item.supplierReference,
        active: true,
      },
      create: {
        productId: product.id,
        slug,
        title: item.name,
        shortDescription: item.shortDescription,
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

    console.log(`  storefront: ${item.name} — ${item.sellingPrice.toFixed(2)} SAR`);
  }

  console.log("Storefront seed complete.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
