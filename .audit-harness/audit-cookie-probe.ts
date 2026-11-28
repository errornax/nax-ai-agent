/**
 * A diagnostic probe for the session cookie flow.
 *
 * It reads the administrator credential from the local credential file at
 * runtime — the secret never appears on a command line and is never printed.
 * It prints only the cookie names and their attribute flags, never their
 * values, so the audit can establish why the session is not reaching the
 * protected pages.
 */

import { readFileSync } from "node:fs";

function readCredentials(): { email: string; password: string } {
  const text = readFileSync(".admin-credentials.txt", "utf8");
  const email = /Email:\s*(\S+)/.exec(text)?.[1];
  const password = /Password:\s*(\S+)/.exec(text)?.[1];

  if (!email || !password) {
    throw new Error("Could not read the administrator credential.");
  }

  return { email, password };
}

async function main() {
  const tokenResponse = await fetch("http://localhost:3000/api/auth/login");
  const tokenPayload = (await tokenResponse.json()) as { token?: string };

  const response = await fetch("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-nexus-csrf": tokenPayload.token ?? "",
    },
    body: JSON.stringify(readCredentials()),
  });

  console.log("login status:", response.status);

  const raw = response.headers.getSetCookie?.() ?? [];

  for (const cookie of raw) {
    const parts = cookie.split(";");
    const name = parts[0]!.split("=")[0];
    const flags = parts.slice(1).map((p) => p.trim().split("=")[0]);
    console.log(`  cookie ${name}  attributes: ${flags.join(", ") || "(none)"}`);
  }

  console.log("all cookie names:", raw.map((c) => c.split("=")[0]).join(", ") || "(none)");
}

main();
