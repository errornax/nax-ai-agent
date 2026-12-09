import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { middleware } from "@/middleware";
import { SESSION_COOKIE_NAME } from "@/modules/auth/cookie-names";
import { createSessionToken } from "@/modules/auth/session";

function request(path: string, cookie?: string): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    headers: cookie ? { cookie } : undefined,
  });
}

describe("public storefront root", () => {
  it("lets an anonymous visitor open the storefront root and the login page", async () => {
    const home = await middleware(request("/"));
    const login = await middleware(request("/login"));

    expect(home.status).not.toBe(307);
    expect(home.headers.get("location")).toBeNull();
    expect(login.status).not.toBe(307);
  });

  it("keeps the admin dashboard, admin office, and protected APIs behind authentication", async () => {
    const dashboard = await middleware(request("/dashboard"));
    const admin = await middleware(request("/admin/office"));
    const payments = await middleware(request("/payments"));
    const snapshot = await middleware(request("/api/office/snapshot"));

    expect(dashboard.status).toBe(307);
    expect(dashboard.headers.get("location")).toContain("/login");
    expect(admin.status).toBe(307);
    expect(admin.headers.get("location")).toContain("/login");
    expect(payments.status).toBe(307);
    expect(snapshot.status).toBe(401);
  });

  it("allows a signed administrator token through to the dashboard", async () => {
    const token = await createSessionToken({
      userId: "user-placeholder",
      email: "security@test.invalid",
      name: "Security Test",
      role: "SUPER_ADMIN",
      sessionId: "sess-public-home",
    });
    const dashboard = await middleware(
      request("/dashboard", `${SESSION_COOKIE_NAME}=${token}`),
    );

    expect(dashboard.status).not.toBe(307);
    expect(dashboard.status).not.toBe(401);
  });
});
