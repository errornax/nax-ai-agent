import { PrismaClient } from "@/generated/prisma";

/**
 * The Prisma namespace, re-exported so a service can type a transaction
 * client without importing the generated client directly.
 */
export type { Prisma } from "@/generated/prisma";

/**
 * Prisma client singleton.
 *
 * Next.js dev server hot-reloads modules, so the client is cached on
 * `globalThis` to avoid exhausting database connections.
 */
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
