import { prisma } from "@/lib/prisma";
import { integrationStatus, appConfig } from "@/config";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

/**
 * Health-check endpoint.
 *
 * Reports liveness, database connectivity and which external integrations
 * are configured. It never exposes credentials or secret values.
 */
export async function GET() {
  const startedAt = Date.now();
  let database: "up" | "down" = "up";
  let databaseError: string | null = null;

  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    database = "down";
    databaseError = error instanceof Error ? error.message : "Unknown database error";
    logger.error("Health check: database unreachable", { error: databaseError });
  }

  const integrations = integrationStatus();
  const healthy = database === "up";

  return Response.json(
    {
      status: healthy ? "ok" : "degraded",
      service: "nexus-ai-corporation",
      version: "0.1.0",
      milestone: "3 — Authentication and Authorization",
      timestamp: new Date().toISOString(),
      latencyMs: Date.now() - startedAt,
      database: { status: database, error: databaseError },
      integrations,
      administratorEmail: appConfig.administratorEmail,
    },
    { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
