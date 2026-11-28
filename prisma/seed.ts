/**
 * Seed data.
 *
 * Seeds the company roster (CEO + 6 employees), their workstations in the 3D
 * office, and the supplier record. It deliberately seeds NO customers, NO
 * orders, NO payments and NO activation codes — creating those would fabricate
 * business activity (absolute rules 7, 8 and 13).
 *
 * The workstation coordinates match `src/lib/office/floor-plan.ts`, so the
 * seeded employees stand in their own department in the 3D office.
 */

import { PrismaClient } from "../src/generated/prisma";
import { DEFAULT_SUPPLIER_BASE_URL } from "../src/lib/workflow/supplier-gateway";

const prisma = new PrismaClient();

interface EmployeeSeed {
  name: string;
  role: string;
  title: string;
  avatar: Record<string, unknown>;
  workstation: { label: string; x: number; z: number; rotationY: number };
}

const EMPLOYEES: EmployeeSeed[] = [
  {
    name: "Alexander Morgan",
    role: "ceo",
    title: "Chief Executive Officer",
    avatar: {
      skin: "#c9a07a",
      hair: "#2f2a26",
      hairStyle: "short",
      suit: "#1f2937",
      shirt: "#f8fafc",
      tie: "#38bdf8",
      accent: "#38bdf8",
      height: 1.82,
      build: "broad",
      glasses: false,
      beard: false,
      accessory: "none",
    },
    workstation: { label: "CEO Desk", x: -13, z: -10.6, rotationY: 0 },
  },
  {
    name: "Sarah Mitchell",
    role: "customer_operations",
    title: "Customer Operations Manager",
    avatar: {
      skin: "#e0b48f",
      hair: "#8b5a2b",
      hairStyle: "bob",
      suit: "#f472b6",
      shirt: "#ffffff",
      tie: "#be185d",
      accent: "#f472b6",
      height: 1.68,
      build: "slim",
      glasses: false,
      beard: false,
      accessory: "lanyard",
    },
    workstation: { label: "Customer Ops", x: -2.6, z: -10.6, rotationY: 0 },
  },
  {
    name: "Daniel Chen",
    role: "supplier_research",
    title: "Supplier Research Specialist",
    avatar: {
      skin: "#e8c39e",
      hair: "#1a1a1a",
      hairStyle: "short",
      suit: "#4a5568",
      shirt: "#e2e8f0",
      tie: "#34d399",
      accent: "#34d399",
      height: 1.74,
      build: "slim",
      glasses: true,
      beard: false,
      accessory: "none",
    },
    workstation: { label: "Supplier Desk", x: 7.4, z: -10.6, rotationY: 0 },
  },
  {
    name: "Michael Carter",
    role: "purchasing",
    title: "Purchasing and Payment Specialist",
    avatar: {
      skin: "#d8a97c",
      hair: "#4a3728",
      hairStyle: "short",
      suit: "#2d3748",
      shirt: "#ffffff",
      tie: "#fb923c",
      accent: "#fb923c",
      height: 1.77,
      build: "average",
      glasses: false,
      beard: true,
      accessory: "none",
    },
    workstation: { label: "Purchasing Desk", x: -14.6, z: 8.4, rotationY: Math.PI },
  },
  {
    name: "Emma Williams",
    role: "digital_delivery",
    title: "Digital Delivery Specialist",
    avatar: {
      skin: "#f0c9a6",
      hair: "#c0392b",
      hairStyle: "long",
      suit: "#5b4b8a",
      shirt: "#f1f5f9",
      tie: "#a78bfa",
      accent: "#a78bfa",
      height: 1.66,
      build: "slim",
      glasses: false,
      beard: false,
      accessory: "none",
    },
    workstation: { label: "Delivery Desk", x: 7.4, z: 10.6, rotationY: Math.PI },
  },
  {
    name: "Sophia Anderson",
    role: "quality_assurance",
    title: "Quality Assurance and Risk Officer",
    avatar: {
      skin: "#e5b892",
      hair: "#5d4037",
      hairStyle: "ponytail",
      suit: "#38574f",
      shirt: "#ecfdf5",
      tie: "#fb7185",
      accent: "#fb7185",
      height: 1.70,
      build: "average",
      glasses: true,
      beard: false,
      accessory: "clipboard",
    },
    workstation: { label: "QA Desk", x: -2.6, z: 10.6, rotationY: Math.PI },
  },
  {
    name: "James Wilson",
    role: "finance",
    title: "Finance and Accounting Officer",
    avatar: {
      skin: "#c88e63",
      hair: "#2b2b2b",
      hairStyle: "receding",
      suit: "#4a4a4a",
      shirt: "#e2e8f0",
      tie: "#fbbf24",
      accent: "#fbbf24",
      height: 1.72,
      build: "average",
      glasses: true,
      beard: false,
      accessory: "none",
    },
    workstation: { label: "Finance Desk", x: 7.4, z: 1.2, rotationY: 0 },
  },
];

async function main() {
  console.log("Seeding NEXUS AI Corporation...");

  const supplier = await prisma.supplier.upsert({
    where: { id: "default-supplier" },
    update: {
      name: "JisTai Store",
      baseUrl: DEFAULT_SUPPLIER_BASE_URL,
    },
    create: {
      id: "default-supplier",
      name: "JisTai Store",
      baseUrl: DEFAULT_SUPPLIER_BASE_URL,
      contactEmail: null,
    },
  });
  console.log(`  supplier: ${supplier.name} (${supplier.baseUrl})`);

  for (const seed of EMPLOYEES) {
    const employee = await prisma.employee.upsert({
      where: { id: `emp-${seed.role}` },
      update: {
        name: seed.name,
        title: seed.title,
        avatar: JSON.stringify(seed.avatar),
      },
      create: {
        id: `emp-${seed.role}`,
        name: seed.name,
        role: seed.role,
        title: seed.title,
        avatar: JSON.stringify(seed.avatar),
        agentStatus: "idle",
      },
    });

    await prisma.workstation.upsert({
      where: { id: `ws-${seed.role}` },
      update: {
        label: seed.workstation.label,
        x: seed.workstation.x,
        z: seed.workstation.z,
        rotationY: seed.workstation.rotationY,
        employeeId: employee.id,
      },
      create: {
        id: `ws-${seed.role}`,
        label: seed.workstation.label,
        x: seed.workstation.x,
        z: seed.workstation.z,
        rotationY: seed.workstation.rotationY,
        employeeId: employee.id,
      },
    });

    console.log(`  employee: ${employee.name} — ${employee.title}`);
  }

  console.log("Seed complete. No orders, payments or activation codes were created.");
}
main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
