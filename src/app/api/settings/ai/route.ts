import { z } from "zod";
import { enforceApiPermission } from "@/modules/auth/guards";
import { validateCsrfPair, readCsrfCookie } from "@/modules/auth/csrf";
import { CSRF_HEADER_NAME } from "@/modules/auth/session";
import { writeAiSettings, PROVIDERS } from "@/lib/services/ai-service";

export const dynamic = "force-dynamic";

const SettingsSchema = z.object({
  provider: z.enum(PROVIDERS).optional(),
  model: z.string().trim().min(1).max(120).optional(),
  apiKey: z.string().trim().max(400).optional(),
  baseUrl: z.string().trim().max(400).optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().min(64).max(64000).optional(),
  demoMode: z.boolean().optional(),
  orchestratorEnabled: z.boolean().optional(),
  orchestratorIntervalSeconds: z.number().int().min(10).max(3600).optional(),
});

/**
 * Save the AI configuration.
 *
 * Only an administrator with the `ai_settings.change` permission may do this.
 * The API key is accepted but never returned.
 */
export async function POST(request: Request) {
  const csrfValid = validateCsrfPair(
    request.headers.get(CSRF_HEADER_NAME),
    readCsrfCookie(request) ?? undefined,
  );

  if (!csrfValid) {
    return Response.json({ error: "Invalid request token." }, { status: 403 });
  }

  const auth = await enforceApiPermission("ai_settings.change");
  if (auth instanceof Response) return auth;

  const body = await request.json().catch(() => null);
  const parsed = SettingsSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid settings." },
      { status: 400 },
    );
  }

  await writeAiSettings(parsed.data);

  return Response.json({ ok: true });
}
