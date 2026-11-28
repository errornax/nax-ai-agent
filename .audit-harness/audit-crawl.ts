/**
 * The audit crawl script.
 *
 * Logs in as the administrator by reading the credential file at runtime —
 * the secret is never passed on a command line and never printed — and then
 * requests every page and every API route, recording the status of each.
 *
 * This script is read-only with respect to business data. It performs no
 * purchase, no payment and no delivery.
 */

import { readFileSync } from "node:fs";

const BASE = process.env.AUDIT_BASE ?? "http://localhost:3000";

interface Credential {
  email: string;
  password: string;
}

function readCredentials(): Credential {
  const text = readFileSync(".admin-credentials.txt", "utf8");
  const email = /Email:\s*(\S+)/.exec(text)?.[1];
  const password = /Password:\s*(\S+)/.exec(text)?.[1];

  if (!email || !password) {
    throw new Error("Could not read the administrator credential.");
  }

  return { email, password };
}

function readCsrf(cookieJar: string): string | null {
  const match = cookieJar
    .split("; ")
    .find((part) => part.startsWith("nexus_csrf="));
  return match ? match.slice("nexus_csrf=".length) : null;
}

const PAGES = [
  "/",
  "/office",
  "/agents",
  "/approvals",
  "/audit",
  "/customers",
  "/delivery",
  "/employees",
  "/finance",
  "/orders",
  "/payments",
  "/payments/reconciliation",
  "/products",
  "/purchasing",
  "/settings",
  "/supplier",
];

const STOREFRONT_PAGES = [
  "/storefront",
  "/storefront/catalog",
  "/storefront/cart",
  "/storefront/checkout",
  "/storefront/confirmation",
  "/storefront/contact",
  "/storefront/search",
  "/storefront/track",
];

async function main() {
  const cookieJar: string[] = [];

  function storeCookies(response: Response) {
    const raw = response.headers.getSetCookie?.() ?? [];
    for (const cookie of raw) {
      // Only the name=value pair is kept; the attributes are irrelevant here.
      const pair = cookie.split(";")[0]!.trim();
      if (!pair) continue;

      // A cookie is replaced, not duplicated: the server issues a fresh
      // pre-login token, and the jar must hold only the current one.
      const name = pair.slice(0, pair.indexOf("="));
      const existing = cookieJar.findIndex((entry) => entry.startsWith(`${name}=`));
      if (existing >= 0) cookieJar[existing] = pair;
      else cookieJar.push(pair);
    }
  }

  function cookieHeader(): string {
    return cookieJar.join("; ");
  }

  // 1. Log in. The login endpoint does not itself require a CSRF token — it
  // is the endpoint that issues one for the session.
  const loginPage = await fetch(`${BASE}/login`);
  storeCookies(loginPage);

  const credentials = readCredentials();

  // The login endpoint requires a CSRF token: fetch one first, then
  // echo it back in the header exactly as the sign-in form does.
  const tokenResponse = await fetch(`${BASE}/api/auth/login`, {
    headers: { cookie: cookieHeader() },
  });
  storeCookies(tokenResponse);
  const tokenPayload = (await tokenResponse.json()) as { token?: string };
  const loginToken = tokenPayload.token ?? "";

  const login = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: cookieHeader(),
      "x-nexus-csrf": loginToken,
    },
    body: JSON.stringify(readCredentials()),
  });

  storeCookies(login);

  console.log(`LOGIN: ${login.status}`);
  if (!login.ok) {
    const body = await login.text();
    console.log(`LOGIN BODY: ${body.slice(0, 300)}`);
    return;
  }

  // The session's CSRF token is issued with the session cookie.
  const csrf = readCsrf(cookieJar.join("\n"));

  // 2. Every authenticated page.
  console.log("\n=== AUTHENTICATED PAGES ===");
  for (const path of PAGES) {
    const response = await fetch(`${BASE}${path}`, {
      headers: { cookie: cookieHeader() },
      redirect: "manual",
    });
    const body = await response.text();

    const markers: string[] = [];
    if (body.includes("Application error")) markers.push("APP_ERROR");
    if (body.includes("This page could not be found")) markers.push("NOT_FOUND");
    if (body.includes("Something went wrong")) markers.push("ERROR_BOUNDARY");

    console.log(
      `${response.status}  ${path.padEnd(28)} ${body.length.toString().padStart(7)} bytes  ${markers.join(",")}`,
    );
  }

  // 3. Every storefront page (no session needed).
  console.log("\n=== STOREFRONT PAGES ===");
  for (const path of STOREFRONT_PAGES) {
    const response = await fetch(`${BASE}${path}`, { redirect: "manual" });
    const body = await response.text();

    const markers: string[] = [];
    if (body.includes("Application error")) markers.push("APP_ERROR");
    if (body.includes("This page could not be found")) markers.push("NOT_FOUND");

    console.log(
      `${response.status}  ${path.padEnd(28)} ${body.length.toString().padStart(7)} bytes  ${markers.join(",")}`,
    );
  }

  // 4. API routes — GET and unauthorised POST probes.
  console.log("\n=== API ROUTES ===");

  const getRoutes = ["/api/health"];
  for (const path of getRoutes) {
    const response = await fetch(`${BASE}${path}`);
    const body = await response.text();
    console.log(`GET  ${path.padEnd(34)} ${response.status}  ${body.slice(0, 90)}`);
  }

  // Unauthorised probes: a mutation without a session must be refused.
  console.log("\n=== UNAUTHENTICATED MUTATION PROBES (must be 401/403) ===");
  const mutations: Array<[string, Record<string, unknown>]> = [
    ["/api/approvals/decide", { orderId: "x", stage: "payment_approval", decision: "approve" }],
    ["/api/payments/verify", { paymentId: "x" }],
    ["/api/payments/reconcile", { transactionIds: [] }],
    ["/api/purchases/execute", { purchaseRequestId: "x", externalReference: "y" }],
    ["/api/purchases/requests", { orderId: "x" }],
    ["/api/quality/inspections", { orderId: "x", checks: [] }],
    ["/api/deliveries/prepare", { orderId: "x" }],
    ["/api/supplier/snapshots", { supplierId: "x" }],
    ["/api/supplier/price-reviews", { id: "x", decision: "accepted" }],
    ["/api/settings/ai", { demoMode: true }],
    ["/api/agents/orchestrate", {}],
    ["/api/reports/export?report=summary&format=csv", {}],
  ];

  for (const [path, body] of mutations) {
    const response = await fetch(`${BASE}${path}`, {
      method: path.includes("export") ? "GET" : "POST",
      headers: { "content-type": "application/json" },
      body: path.includes("export") ? undefined : JSON.stringify(body ?? {}),
      // The redirect to the sign-in page must not be followed, or the real
      // status of the refusal is lost.
      redirect: "manual",
    });

    const text = await response.text();
    const refused = response.status === 401 || response.status === 403 || response.status === 307;
    console.log(
      `${refused ? "REFUSED" : "CHECK   "}  ${path.padEnd(42)} ${response.status}  ${text.slice(0, 70)}`,
    );
  }

  // 5. Log out.
  const logout = await fetch(`${BASE}/api/auth/logout`, {
    method: "POST",
    headers: { "x-nexus-csrf": csrf ?? "", cookie: cookieHeader() },
  });
  console.log(`\nLOGOUT: ${logout.status}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
