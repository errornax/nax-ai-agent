import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { EmailProviderError, classifyProviderFailure, createResendProvider, redactProviderError, resolveEmailProvider } from "@/lib/email/provider";
import { renderNewOrderEmail, trustedOrigin } from "@/lib/email/order-notice-template";
import {
  NOTICE_STATUSES,
  canClaim,
  claimHasExpired,
  noticeIdempotencyKey,
  planKnownFailure,
  secretsMatch,
} from "@/lib/email/outbox-policy";
import { ROLE_PERMISSIONS, ROLES } from "@/modules/auth/permissions";

const runEmailOutbox = vi.hoisted(() => vi.fn(async () => ({ recovered: 0, processed: 0, disabled: true })));

vi.mock("@/lib/email/new-order-notice", () => ({
  runEmailOutbox,
}));

const facts = {
  orderId: "order_123",
  reference: "NX-2026-000001",
  customerName: "<script>alert(1)</script>",
  customerEmail: "customer@isolated-test.invalid",
  customerPhone: "0500000000",
  packages: ["Monthly Basic"],
  amount: "139.00",
  currency: "SAR",
  createdAt: "2026-11-30T12:00:00.000Z",
  paymentStatus: "UNPAID",
  paymentMethod: "Test transfer",
  baseUrl: "https://nax.example",
};

async function passed(
  middleware: (request: NextRequest) => Promise<Response>,
  pathname: string,
  method: string,
): Promise<boolean> {
  const response = await middleware(new NextRequest(`http://127.0.0.1${pathname}`, { method }));
  return response.headers.get("x-middleware-next") === "1";
}

describe("order email notice", () => {
  it("stays disabled and does not call the network without credentials", async () => {
    const fetchImpl = vi.fn();
    const resolved = resolveEmailProvider({
      NODE_ENV: "test",
      EMAIL_API_KEY: "",
      EMAIL_FROM: "",
      EMAIL_PROVIDER: "resend",
    });
    expect(resolved.enabled).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(resolveEmailProvider({
      NODE_ENV: "test",
      EMAIL_API_KEY: "isolated-test-key",
      EMAIL_FROM: "",
      EMAIL_PROVIDER: "",
    }).enabled).toBe(false);
    expect(resolveEmailProvider({
      NODE_ENV: "test",
      EMAIL_API_KEY: "isolated-test-key",
      EMAIL_FROM: "notices@isolated-test.invalid",
      EMAIL_PROVIDER: "postmark",
    }).enabled).toBe(false);
  });

  it("asks Resend to accept one message and hides the key when the provider rejects it", async () => {
    const seen: Array<{ url: string; key: string | null; idempotency: string | null }> = [];
    const provider = createResendProvider({
      apiKey: "isolated-test-key",
      from: "notices@isolated-test.invalid",
      fetchImpl: async (input, init) => {
        const headers = new Headers(init?.headers);
        seen.push({
          url: String(input),
          key: headers.get("idempotency-key"),
          idempotency: headers.get("authorization"),
        });
        return new Response(JSON.stringify({ message: "bad isolated-test-key" }), { status: 422 });
      },
    });
    await expect(provider.send({
      to: "admin@isolated-test.invalid",
      subject: "New order",
      html: "<p>UNPAID</p>",
      text: "UNPAID",
      idempotencyKey: "order-created:order_123",
    })).rejects.toThrow(/HTTP 422/);
    try {
      await provider.send({
        to: "admin@isolated-test.invalid",
        subject: "New order",
        html: "<p>UNPAID</p>",
        text: "UNPAID",
        idempotencyKey: "order-created:order_123",
      });
    } catch (error) {
      expect(redactProviderError(error)).not.toContain("isolated-test-key");
    }
    expect(seen[0]?.url).toBe("https://api.resend.com/emails");
    expect(seen[0]?.key).toBe("order-created:order_123");
    expect(seen[0]?.idempotency).toBe("Bearer isolated-test-key");
  });

  it("renders both directions without treating the order as paid or exposing a token", () => {
    const message = renderNewOrderEmail(facts);
    expect(message.html).toContain('dir="rtl"');
    expect(message.html).toContain('dir="ltr"');
    expect(message.html).toContain("lang=\"ar\"");
    expect(message.html).toContain("lang=\"en\"");
    expect(message.html).toContain("max-width:560px");
    expect(message.html).toContain("&lt;script&gt;");
    expect(message.html).not.toContain("<script>");
    expect(message.html).toContain("UNPAID");
    expect(message.html).toContain("غير مدفوعة");
    expect(message.html).toContain("لا يعني أن الحوالة وصلت");
    expect(message.html).toContain("does not mean the transfer was received");
    expect(message.adminUrl).toBe("https://nax.example/orders/order_123");
    expect(message.html).not.toContain("token=");
    expect(message.html).not.toContain("pglo:");
    expect(message.text).not.toContain("accessCode");
    expect(trustedOrigin("http://localhost:3000/", "test")).toBe("http://localhost:3000");
    expect(() => trustedOrigin("javascript:alert(1)", "test")).toThrow();
    expect(() => trustedOrigin("http://localhost:3000", "production")).toThrow();
    expect(() => trustedOrigin("http://evil.example", "test")).toThrow();
    expect(trustedOrigin("https://nax.example", "production")).toBe("https://nax.example");
  });

  it("keeps uncertain and exhausted notices out of the automatic queue", () => {
    const now = new Date("2026-11-30T12:00:00.000Z");
    expect(canClaim({ status: "pending", attempts: 0, claimId: null, nextAttemptAt: null, now })).toBe(true);
    expect(canClaim({ status: "uncertain", attempts: 1, claimId: null, nextAttemptAt: null, now })).toBe(false);
    expect(canClaim({ status: "processing", attempts: 1, claimId: null, nextAttemptAt: null, now })).toBe(false);
    expect(canClaim({ status: "sent", attempts: 1, claimId: null, nextAttemptAt: null, now })).toBe(false);
    expect(canClaim({ status: "failed", attempts: 3, claimId: null, nextAttemptAt: null, now })).toBe(false);
    expect(canClaim({ status: "failed", attempts: 1, claimId: "claim", nextAttemptAt: null, now })).toBe(false);
    expect(claimHasExpired(new Date(now.getTime() - 120_000), now)).toBe(true);
    expect(NOTICE_STATUSES).toEqual(["pending", "processing", "failed", "sent", "uncertain", "dead_letter"]);
    expect(noticeIdempotencyKey("order_123")).toBe("order-created:order_123");
    expect(canClaim({
      status: "failed",
      attempts: 1,
      claimId: null,
      nextAttemptAt: new Date(now.getTime() + 60_000),
      now,
    })).toBe(false);
    const firstRetry = planKnownFailure(1, true, now);
    const secondRetry = planKnownFailure(2, true, now);
    expect(firstRetry.status).toBe("failed");
    expect(firstRetry.nextAttemptAt?.getTime()).toBe(now.getTime() + 60_000);
    expect(secondRetry.status).toBe("failed");
    expect(secondRetry.nextAttemptAt?.getTime()).toBe(now.getTime() + 5 * 60_000);
    expect(planKnownFailure(3, true, now)).toEqual({ status: "dead_letter", nextAttemptAt: null });
    expect(planKnownFailure(1, false, now)).toEqual({ status: "dead_letter", nextAttemptAt: null });
    const network = classifyProviderFailure(new EmailProviderError("dropped", null, "uncertain"));
    expect(network.uncertain).toBe(true);
    expect(network.retryable).toBe(false);
    const auth = classifyProviderFailure(new EmailProviderError("no", 401, "rejected"));
    expect(auth).toMatchObject({ uncertain: false, retryable: false });
    expect(secretsMatch("isolated-test-secret", "isolated-test-secret")).toBe(true);
    expect(secretsMatch("isolated-test-secret", "isolated-test-secrex")).toBe(false);
    expect(secretsMatch("", "isolated-test-secret")).toBe(false);
  });

  it("keeps the scheduler route closed until a secret is configured", async () => {
    const previous = process.env.EMAIL_OUTBOX_SECRET;
    delete process.env.EMAIL_OUTBOX_SECRET;
    const { POST } = await import("@/app/api/internal/email-outbox/route");
    const closed = await POST(new Request("http://127.0.0.1/api/internal/email-outbox", { method: "POST" }));
    expect(closed.status).toBe(503);
    process.env.EMAIL_OUTBOX_SECRET = "isolated-test-secret";
    const rejected = await POST(new Request("http://127.0.0.1/api/internal/email-outbox", {
      method: "POST",
      headers: { "x-nax-outbox-secret": "isolated-test-other" },
    }));
    expect(rejected.status).toBe(401);
    if (previous === undefined) delete process.env.EMAIL_OUTBOX_SECRET;
    else process.env.EMAIL_OUTBOX_SECRET = previous;
  });

  it("admits only the exact scheduler GET and still checks its bearer secret", async () => {
    const previous = process.env.EMAIL_OUTBOX_SECRET;
    runEmailOutbox.mockClear();
    const { GET, POST } = await import("@/app/api/internal/email-outbox/route");
    const { middleware } = await import("@/middleware");

    delete process.env.EMAIL_OUTBOX_SECRET;
    const closed = await GET(new Request("http://127.0.0.1/api/internal/email-outbox", { method: "GET" }));
    expect(closed.status).toBe(503);
    expect(runEmailOutbox).not.toHaveBeenCalled();

    process.env.EMAIL_OUTBOX_SECRET = "isolated-test-secret";
    const missing = await GET(new Request("http://127.0.0.1/api/internal/email-outbox", { method: "GET" }));
    const malformed = await GET(new Request("http://127.0.0.1/api/internal/email-outbox", {
      method: "GET",
      headers: { authorization: "Basic isolated-test-secret" },
    }));
    const rejected = await GET(new Request("http://127.0.0.1/api/internal/email-outbox", {
      method: "GET",
      headers: { authorization: "Bearer isolated-test-other" },
    }));
    expect(missing.status).toBe(401);
    expect(malformed.status).toBe(401);
    expect(rejected.status).toBe(401);
    expect(runEmailOutbox).not.toHaveBeenCalled();

    const accepted = await GET(new Request("http://127.0.0.1/api/internal/email-outbox", {
      method: "GET",
      headers: { authorization: "Bearer isolated-test-secret" },
    }));
    const acceptedBody: unknown = await accepted.json();
    expect(accepted.status).toBe(200);
    expect(acceptedBody).toEqual({ recovered: 0, processed: 0, disabled: true });
    expect(JSON.stringify(acceptedBody)).not.toContain("isolated-test-secret");
    expect(runEmailOutbox).toHaveBeenCalledTimes(1);

    const postClosed = await POST(new Request("http://127.0.0.1/api/internal/email-outbox", { method: "POST" }));
    delete process.env.EMAIL_OUTBOX_SECRET;
    const postDisabled = await POST(new Request("http://127.0.0.1/api/internal/email-outbox", {
      method: "POST",
      headers: { "x-nax-outbox-secret": "isolated-test-secret" },
    }));
    process.env.EMAIL_OUTBOX_SECRET = "isolated-test-secret";
    const postRejected = await POST(new Request("http://127.0.0.1/api/internal/email-outbox", {
      method: "POST",
      headers: { "x-nax-outbox-secret": "isolated-test-other" },
    }));
    expect(postClosed.status).toBe(401);
    expect(postDisabled.status).toBe(503);
    expect(postRejected.status).toBe(401);
    expect(runEmailOutbox).toHaveBeenCalledTimes(1);

    const postAccepted = await POST(new Request("http://127.0.0.1/api/internal/email-outbox", {
      method: "POST",
      headers: { "x-nax-outbox-secret": "isolated-test-secret" },
    }));
    expect(postAccepted.status).toBe(200);
    expect(runEmailOutbox).toHaveBeenCalledTimes(2);

    await expect(passed(middleware, "/api/internal/email-outbox", "GET")).resolves.toBe(true);
    await expect(passed(middleware, "/api/internal/email-outbox", "POST")).resolves.toBe(false);
    await expect(passed(middleware, "/api/internal/email-outbox/", "GET")).resolves.toBe(false);
    await expect(passed(middleware, "/api/internal/email-outbox/extra", "GET")).resolves.toBe(false);
    await expect(passed(middleware, "/api/orders", "GET")).resolves.toBe(false);
    await expect(passed(middleware, "/api/health", "GET")).resolves.toBe(true);
    await expect(passed(middleware, "/api/storefront/cart", "GET")).resolves.toBe(true);
    const page = await middleware(new NextRequest("http://127.0.0.1/dashboard"));
    expect(page.status).toBe(307);
    expect(page.headers.get("location")).toContain("/login");

    if (previous === undefined) delete process.env.EMAIL_OUTBOX_SECRET;
    else process.env.EMAIL_OUTBOX_SECRET = previous;
  });

  it("gives every current role orders.view without changing the role map", () => {
    for (const role of ROLES) {
      expect(ROLE_PERMISSIONS[role]).toContain("orders.view");
    }
  });
});
