/**
 * API authorisation, status codes, and security headers.
 *
 * Pages keep their login redirect. API calls return 401 or 403.
 * These tests use the isolated database and do not send email.
 */

import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { middleware } from "@/middleware";
import { securityHeaders } from "@/lib/security-headers";
import {
  createSessionToken,
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  SESSION_COOKIE_NAME,
} from "@/modules/auth/session";
import { addToCart, getOrCreateCart, updateCartItem } from "@/modules/storefront/cart";
import { GET as health } from "@/app/api/health/route";
import { TEST_ADMIN_EMAIL } from "../scripts/test-fixtures";

const cookieJar: Array<{ name: string; value: string }> = [];

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const found = cookieJar.find((entry) => entry.name === name);
      return found ? { name, value: found.value } : undefined;
    },
    set: () => undefined,
    delete: () => undefined,
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));

const { POST: createPurchaseRequestRoute } = await import("@/app/api/purchases/requests/route");
const { POST: addNote } = await import("@/app/api/orders/[id]/notes/route");

async function signIn(userId: string, role: "SUPER_ADMIN" | "READ_ONLY"): Promise<void> {
  const sessionId = `sess-sec-${userId}-${Date.now()}-${Math.random()}`;
  const token = await createSessionToken({
    userId,
    email: "security@test.invalid",
    name: "Security Test",
    role,
    sessionId,
  });

  await prisma.session.create({
    data: {
      id: sessionId,
      userId,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    },
  });

  cookieJar.length = 0;
  cookieJar.push({ name: SESSION_COOKIE_NAME, value: token });
}

function request(path: string, body: unknown, csrf: string | null) {
  const headers = new Headers({ "content-type": "application/json" });
  if (csrf) {
    headers.set("cookie", `${CSRF_COOKIE_NAME}=${csrf}`);
    headers.set(CSRF_HEADER_NAME, csrf);
  }
  return new NextRequest(`http://localhost:3000${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

describe("API security", () => {
  beforeEach(() => {
    cookieJar.length = 0;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: "@security-test.invalid" } } });
    await prisma.cart.deleteMany({ where: { token: { startsWith: "unused" } } });
    await prisma.$disconnect();
  });

  it("returns 401 for an unauthenticated API call and redirects a page", async () => {
    const api = await middleware(new NextRequest("http://localhost:3000/api/payments/verify", { method: "POST" }));
    expect(api.status).toBe(401);
    expect(api.headers.get("location")).toBeNull();
    const body = (await api.json()) as { error: string };
    expect(body.error).toMatch(/Authentication is required/);

    const page = await middleware(new NextRequest("http://localhost:3000/payments"));
    expect(page.status).toBe(307);
    expect(page.headers.get("location")).toContain("/login");
  });

  it("leaves the public health route and a valid session token alone", async () => {
    const healthResponse = await middleware(new NextRequest("http://localhost:3000/api/health"));
    expect(healthResponse.status).not.toBe(401);
    expect(healthResponse.status).not.toBe(307);

    const token = await createSessionToken({
      userId: "user-placeholder",
      email: "security@test.invalid",
      name: "Security Test",
      role: "READ_ONLY",
      sessionId: "sess-middleware-only",
    });
    const allowed = await middleware(
      new NextRequest("http://localhost:3000/api/reports/export", {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
      }),
    );
    expect(allowed.status).not.toBe(401);
    expect(allowed.status).not.toBe(307);
  });

  it("sets the safe headers and withholds HSTS unless it is explicitly enabled", () => {
    const names = securityHeaders().map((header) => header.key);
    expect(names).toEqual([
      "X-Content-Type-Options",
      "X-Frame-Options",
      "Referrer-Policy",
      "Permissions-Policy",
      "Content-Security-Policy",
    ]);
    expect(securityHeaders().find((header) => header.key === "X-Frame-Options")?.value).toBe("DENY");
    expect(securityHeaders({ enableHsts: true }).map((header) => header.key)).toContain(
      "Strict-Transport-Security",
    );
  });

  it("does not publish the administrator identity or a database error from health", async () => {
    const response = await health();
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).not.toHaveProperty("administratorEmail");
    const database = body.database as { status: string; error?: string };
    expect(database.status).toBe("up");
    expect(database.error).toBeUndefined();
  });

  it("rejects a read-only account that tries to raise a purchase request", async () => {
    const role = await prisma.role.upsert({
      where: { name: "READ_ONLY" },
      update: {},
      create: { name: "READ_ONLY", description: "Read only", permissions: "" },
    });
    const reader = await prisma.user.create({
      data: {
        email: `reader-${Date.now()}@security-test.invalid`,
        name: "Reader",
        passwordHash: "not-used",
        roleId: role.id,
        active: true,
      },
    });
    await signIn(reader.id, "READ_ONLY");

    const before = await prisma.purchaseRequest.count();
    const response = await createPurchaseRequestRoute(
      request("/api/purchases/requests", { orderId: "missing" }, "csrf-token"),
    );

    expect(response.status).toBe(403);
    expect(response.headers.get("location")).toBeNull();
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/permission/i);
    expect(await prisma.purchaseRequest.count()).toBe(before);
  });

  it("rejects a missing CSRF token and an invalid purchase payload", async () => {
    const admin = await prisma.user.findUnique({ where: { email: TEST_ADMIN_EMAIL } });
    await signIn(admin!.id, "SUPER_ADMIN");

    const csrf = await createPurchaseRequestRoute(
      request("/api/purchases/requests", { orderId: "missing" }, null),
    );
    expect(csrf.status).toBe(403);
    const csrfBody = (await csrf.json()) as { error: string };
    expect(csrfBody.error).toMatch(/token/i);

    const invalid = await createPurchaseRequestRoute(
      request("/api/purchases/requests", { orderId: "" }, "csrf-token"),
    );
    expect(invalid.status).toBe(400);
  });

  it("refuses a read-only account that tries to annotate an order", async () => {
    const role = await prisma.role.findUnique({ where: { name: "READ_ONLY" } });
    const reader = await prisma.user.create({
      data: {
        email: `notes-${Date.now()}@security-test.invalid`,
        name: "Notes Reader",
        passwordHash: "not-used",
        roleId: role!.id,
        active: true,
      },
    });
    await signIn(reader.id, "READ_ONLY");

    const response = await addNote(request("/api/orders/missing/notes", { note: "should not land" }, "csrf-token"), {
      params: Promise.resolve({ id: "missing-order" }),
    });

    expect(response.status).toBe(403);
    expect(response.headers.get("location")).toBeNull();
  });

  it("refuses to change a cart line that belongs to another cart", async () => {
    const product = await prisma.storefrontProduct.findFirst({ where: { active: true } });
    expect(product).not.toBeNull();

    const owner = await getOrCreateCart(null);
    const stranger = await getOrCreateCart(null);
    const cart = await addToCart(owner.token, product!.id, 1);
    const lineId = cart.lines[0]?.id;
    expect(lineId).toBeTruthy();

    await expect(updateCartItem(stranger.token, lineId!, 2)).rejects.toThrow(/not in your cart/i);

    const unchanged = await prisma.cartItem.findUnique({ where: { id: lineId! } });
    expect(unchanged?.quantity).toBe(1);

    await prisma.cart.deleteMany({ where: { id: { in: [owner.id, stranger.id] } } });
  });
});
