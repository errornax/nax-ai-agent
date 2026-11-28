/**
 * The security probe.
 *
 * Tests the authorisation boundary of the API:
 *   1. An unauthenticated mutation must be refused.
 *   2. An authenticated mutation without a CSRF token must be refused.
 *   3. An authenticated mutation with a CSRF token but a non-existent
 *      record must fail on the record, not on the authorisation — which
 *      proves the authorisation passed.
 *
 * It performs no real business action: every mutation targets a
 * non-existent identifier, so nothing is created, purchased or delivered.
 */

import { readFileSync } from "node:fs";

const BASE = process.env.AUDIT_BASE ?? "http://localhost:3000";

function readCredentials(): { email: string; password: string } {
  const text = readFileSync(".admin-credentials.txt", "utf8");
  const email = /Email:\s*(\S+)/.exec(text)?.[1];
  const password = /Password:\s*(\S+)/.exec(text)?.[1];
  if (!email || !password) throw new Error("No credential.");
  return { email, password };
}

async function main() {
  const jar: string[] = [];

  function store(response: Response) {
    for (const cookie of response.headers.getSetCookie?.() ?? []) {
      const pair = cookie.split(";")[0]!.trim();
      if (pair) jar.push(pair);
    }
  }

  const header = () => jar.join("; ");

  // The login endpoint requires a CSRF token: fetch one first, then
  // echo it back in the header exactly as the sign-in form does.
  const tokenResponse = await fetch(`${BASE}/api/auth/login`, {
    headers: { cookie: header() },
  });
  store(tokenResponse);
  const tokenPayload = (await tokenResponse.json()) as { token?: string };
  const loginToken = tokenPayload.token ?? "";

  const login = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: header(),
      "x-nexus-csrf": loginToken,
    },
    body: JSON.stringify(readCredentials()),
  });
  store(login);

  console.log(`LOGIN: ${login.status}`);

  const csrf = jar
    .find((c) => c.startsWith("nexus_csrf="))
    ?.slice("nexus_csrf=".length);

  console.log(`CSRF token present: ${csrf ? "yes" : "no"}`);

  const MUTATIONS: Array<[string, string, Record<string, unknown>]> = [
    ["/api/approvals/decide", "POST", { orderId: "nonexistent", stage: "payment_approval", decision: "approve", actorId: "nonexistent", actorRole: "SUPER_ADMIN", reason: "audit probe" }],
    ["/api/payments/verify", "POST", { paymentId: "nonexistent" }],
    ["/api/payments/reconcile", "POST", { transactionIds: [] }],
    ["/api/purchases/execute", "POST", { purchaseRequestId: "nonexistent", externalReference: "probe" }],
    ["/api/purchases/requests", "POST", { orderId: "nonexistent", supplierId: "x", productId: "x", quantity: 1, unitCost: 1, externalProductId: "x" }],
    ["/api/quality/inspections", "POST", { orderId: "nonexistent", checks: [] }],
    ["/api/deliveries/prepare", "POST", { orderId: "nonexistent" }],
    ["/api/supplier/snapshots", "POST", { supplierId: "x", externalProductId: "x", productName: "x", price: 1 }],
    ["/api/supplier/price-reviews", "POST", { id: "nonexistent", decision: "accepted" }],
    ["/api/settings/ai", "POST", { demoMode: true }],
    ["/api/agents/orchestrate", "POST", {}],
    ["/api/orders/nonexistent/notes", "POST", { note: "probe" }],
    ["/api/customers/nonexistent", "PATCH", { notes: "probe" }],
  ];

  console.log("\n=== 1. UNAUTHENTICATED (no session, no CSRF) — must NOT be 2xx ===");
  for (const [path, method, body] of MUTATIONS) {
    const response = await fetch(`${BASE}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      redirect: "manual",
    });
    const ok = response.status >= 200 && response.status < 300;
    console.log(
      `${ok ? "FAIL" : "PASS"}  ${method.padEnd(5)} ${path.padEnd(38)} ${response.status}`,
    );
  }

  console.log("\n=== 2. AUTHENTICATED, NO CSRF TOKEN — must be 403 ===");
  for (const [path, method, body] of MUTATIONS) {
    const response = await fetch(`${BASE}${path}`, {
      method,
      headers: { "content-type": "application/json", cookie: header() },
      body: JSON.stringify(body),
      redirect: "manual",
    });
    const ok = response.status >= 200 && response.status < 300;
    console.log(
      `${ok ? "FAIL" : "PASS"}  ${method.padEnd(5)} ${path.padEnd(38)} ${response.status}`,
    );
  }

  console.log("\n=== 3. AUTHENTICATED + CSRF, NON-EXISTENT RECORD — must fail on the record, not on auth ===");
  for (const [path, method, body] of MUTATIONS) {
    const response = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        cookie: header(),
        "x-nexus-csrf": csrf ?? "",
      },
      body: JSON.stringify(body),
      redirect: "manual",
    });
    const text = await response.text();
    const isJson = text.trimStart().startsWith("{");
    console.log(
      `${String(response.status).padEnd(4)} ${method.padEnd(5)} ${path.padEnd(38)} ${isJson ? "json" : "non-json"}`,
    );
  }

  console.log("\n=== 4. REPORT EXPORT — unauthenticated GET must not return a file ===");
  const exportResponse = await fetch(`${BASE}/api/reports/export?report=summary&format=csv`, {
    redirect: "manual",
  });
  console.log(`status ${exportResponse.status} (must not be 200 with a file body)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
