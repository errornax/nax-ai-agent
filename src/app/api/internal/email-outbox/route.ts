import { runEmailOutbox } from "@/lib/email/new-order-notice";
import { secretsMatch } from "@/lib/email/outbox-policy";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * Run one outbox pass.
 *
 * GET is the scheduler entry. Middleware admits only that exact path, and
 * this handler still requires EMAIL_OUTBOX_SECRET. POST keeps its own header
 * check. Neither handler sends when the email provider is disabled.
 */
export async function POST(request: Request) {
  const expected = process.env.EMAIL_OUTBOX_SECRET?.trim() ?? "";
  const supplied = request.headers.get("x-nax-outbox-secret") ?? "";
  if (!expected || !secretsMatch(expected, supplied)) {
    return Response.json(
      { error: expected ? "Authentication is required." : "Email outbox is disabled." },
      { status: expected ? 401 : 503, headers: NO_STORE },
    );
  }

  const result = await runEmailOutbox();
  return Response.json(result, { headers: NO_STORE });
}

/** Accept the scheduler bearer token, then run the existing outbox once. */
export async function GET(request: Request) {
  const expected = process.env.EMAIL_OUTBOX_SECRET?.trim() ?? "";
  if (!expected) {
    return Response.json(
      { error: "Email outbox is disabled." },
      { status: 503, headers: NO_STORE },
    );
  }

  const supplied = bearerToken(request);
  if (supplied === null || !secretsMatch(expected, supplied)) {
    return Response.json(
      { error: "Authentication is required." },
      { status: 401, headers: NO_STORE },
    );
  }

  const result = await runEmailOutbox();
  return Response.json(result, { headers: NO_STORE });
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer (.+)$/.exec(header);
  return match?.[1] ?? null;
}
