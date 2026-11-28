/**
 * A diagnostic for the session token.
 *
 * It logs in, reads the session cookie the server issued, and then asks the
 * server's own verification function whether that token is valid. Only the
 * token's length and the verification outcome are printed — never the token.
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
  const tokenResponse = await fetch(`${BASE}/api/auth/login`);
  const tokenPayload = (await tokenResponse.json()) as { token?: string };

  const response = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-nexus-csrf": tokenPayload.token ?? "",
    },
    body: JSON.stringify(readCredentials()),
  });

  console.log("login:", response.status);

  const raw = response.headers.getSetCookie?.() ?? [];
  const sessionCookie = raw.find((c) => c.startsWith("nexus_session="));

  if (!sessionCookie) {
    console.log("NO SESSION COOKIE ISSUED");
    return;
  }

  const token = sessionCookie.split(";")[0]!.slice("nexus_session=".length);
  console.log("session token length:", token.length);
  console.log("token segments:", token.split(".").length);

  // Ask the server's own verification function.
  const { verifySessionToken } = await import("../src/modules/auth/session");
  const result = await verifySessionToken(token);

  console.log("verifySessionToken ->", JSON.stringify(result));

  // And the middleware's own path, with the cookie attached.
  const page = await fetch(`${BASE}/office`, {
    headers: { cookie: `nexus_session=${token}` },
    redirect: "manual",
  });
  console.log("GET /office with cookie ->", page.status, page.headers.get("location") ?? "");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
