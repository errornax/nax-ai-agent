import { describe, expect, it, vi } from "vitest";
import { appConfig } from "@/config";
import { resolveEmailProvider } from "@/lib/email/provider";
import {
  ADMINISTRATOR_TEST_RECIPIENT,
  sendAdministratorTestEmail,
} from "@/lib/email/admin-test-mail";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

const testRecipient = "jobnax640@gmail.com";

describe("administrator test email", () => {
  it("sends only to the administrator and refuses every other address", async () => {
    const seen: Array<{ to: unknown; authorization: string | null }> = [];
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      seen.push({
        to: JSON.parse(String(init?.body)).to,
        authorization: headers.get("authorization"),
      });
      return new Response(JSON.stringify({ id: "msg_isolated_test" }), { status: 200 });
    });

    const sent = await sendAdministratorTestEmail({
      apiKey: "isolated-test-key",
      from: "notices@isolated-test.invalid",
      fetchImpl,
    });
    expect(sent.messageId).toBe("msg_isolated_test");
    expect(seen).toEqual([{ to: [testRecipient], authorization: "Bearer isolated-test-key" }]);
    expect(ADMINISTRATOR_TEST_RECIPIENT).toBe(testRecipient);
    expect(ADMINISTRATOR_TEST_RECIPIENT).not.toBe(appConfig.administratorEmail);

    const refused = [
      "customer@example.com",
      `${testRecipient},customer@example.com`,
      "not-an-email",
      appConfig.administratorEmail,
    ];
    for (const requestedRecipient of refused) {
      await expect(sendAdministratorTestEmail({
        apiKey: "isolated-test-key",
        from: "notices@isolated-test.invalid",
        requestedRecipient,
        fetchImpl,
      })).rejects.toThrow("The test message can be sent only to the administrator.");
    }
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    await sendAdministratorTestEmail({
      apiKey: "isolated-test-key",
      from: "notices@isolated-test.invalid",
      requestedRecipient: ` ${testRecipient.toUpperCase()} `,
      fetchImpl,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(seen[1]?.to).toEqual([testRecipient]);
  });

  it("does not call Resend without test credentials and hides the key", async () => {
    const fetchImpl = vi.fn();
    await expect(sendAdministratorTestEmail({
      apiKey: "",
      from: "notices@isolated-test.invalid",
      fetchImpl,
    })).rejects.toThrow("Email delivery is disabled.");
    expect(fetchImpl).not.toHaveBeenCalled();

    await expect(sendAdministratorTestEmail({
      apiKey: "isolated-test-key",
      from: "notices@isolated-test.invalid",
      fetchImpl: async () => new Response("isolated-test-key", { status: 401 }),
    })).rejects.toThrow(/HTTP 401/);
    try {
      await sendAdministratorTestEmail({
        apiKey: "isolated-test-key",
        from: "notices@isolated-test.invalid",
        fetchImpl: async () => new Response("isolated-test-key", { status: 401 }),
      });
    } catch (error) {
      expect(error instanceof Error ? error.message : "").not.toContain("isolated-test-key");
    }
  });

  it("does not enable order notices when only the test credentials exist", () => {
    expect(resolveEmailProvider({
      NODE_ENV: "test",
      EMAIL_API_KEY: "",
      EMAIL_FROM: "",
      EMAIL_TEST_API_KEY: "isolated-test-key",
      EMAIL_TEST_FROM: "notices@isolated-test.invalid",
    }).enabled).toBe(false);
  });

  it("rejects a caller-selected recipient before any send", async () => {
    const fetchImpl = vi.spyOn(globalThis, "fetch");
    const { POST } = await import("@/app/api/internal/email-test/route");
    const response = await POST(new Request("http://127.0.0.1/api/internal/email-test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: "customer@example.com", orderId: "order_123" }),
    }));
    expect(response.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
    fetchImpl.mockRestore();
  });
});
