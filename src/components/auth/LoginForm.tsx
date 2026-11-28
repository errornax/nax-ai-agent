"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useI18n } from "@/components/providers/I18nProvider";
import { CSRF_HEADER_NAME } from "@/modules/auth/cookie-names";

/**
 * Administrator sign-in form.
 *
 * The form posts to the login API route. On failure the server's generic
 * message is shown verbatim — it never distinguishes "unknown email" from
 * "wrong password".
 *
 * The request carries a CSRF token, so a cross-site page cannot force a
 * visitor into a session they did not start.
 */
export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { locale } = useI18n();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [csrfToken, setCsrfToken] = useState<string | null>(null);

  const nextPath = searchParams.get("next") ?? "/";
  const reason = searchParams.get("reason");

  // The pre-login CSRF token is fetched once and echoed on the sign-in
  // request. It is also read straight from the cookie, which is set as a
  // side-effect of the fetch.
  const loadToken = useCallback(async () => {
    try {
      const response = await fetch("/api/auth/login", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) return;
      const payload = (await response.json()) as { token?: string };
      if (payload.token) setCsrfToken(payload.token);
    } catch {
      // The request will fail loudly at the server if the token is required.
    }
  }, []);

  useEffect(() => {
    void loadToken();
  }, [loadToken]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    const headers: Record<string, string> = { "Content-Type": "application/json" };

    if (csrfToken) {
      headers[CSRF_HEADER_NAME] = csrfToken;
    }

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers,
        credentials: "same-origin",
        body: JSON.stringify({ email, password }),
      });

      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        retryAfterSeconds?: number;
      };

      if (!response.ok || !payload.ok) {
        setError(payload.error ?? "Sign-in failed.");
        setSubmitting(false);
        // The token may have been rotated or expired — fetch a fresh one so
        // the next attempt is not refused for the same reason.
        void loadToken();
        return;
      }

      router.replace(nextPath);
      router.refresh();
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full max-w-sm">
      <div className="mb-7 text-center">
        <span className="mx-auto grid h-11 w-11 place-items-center rounded-[13px] bg-[var(--nx-accent)] text-base font-bold text-[var(--nx-accent-fg)]">
          N
        </span>
        <h1 className="mt-4 text-lg font-semibold tracking-tight text-[var(--nx-text)]">
          Administrator sign-in
        </h1>
        <p className="mt-1.5 text-sm text-[var(--nx-text-muted)]">
          NEXUS AI Corporation operations console
        </p>
      </div>

      {reason === "revoked" && (
        <div className="mb-4 rounded-[10px] border border-[var(--nx-warning-border)] bg-[var(--nx-warning-muted)] px-3.5 py-2.5 text-xs text-[var(--nx-warning)]">
          Your session has ended. Please sign in again.
        </div>
      )}

      {reason === "inactive" && (
        <div className="mb-4 rounded-[10px] border border-[var(--nx-error-border)] bg-[var(--nx-error-muted)] px-3.5 py-2.5 text-xs text-[var(--nx-error)]">
          This account is not active. Contact the system owner.
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          type="email"
          name="email"
          label="Email"
          dir="ltr"
          autoComplete="username"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="admin@nexus.ai"
        />

        <Input
          type="password"
          name="password"
          label="Password"
          dir="ltr"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="••••••••••••"
        />

        {error && (
          <div
            role="alert"
            className="rounded-[10px] border border-[var(--nx-error-border)] bg-[var(--nx-error-muted)] px-3.5 py-2.5 text-xs text-[var(--nx-error)]"
          >
            {error}
          </div>
        )}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          loading={submitting}
        >
          Sign in
        </Button>
      </form>

      <p className="mt-6 text-center text-[0.6875rem] leading-relaxed text-[var(--nx-text-subtle)]">
        Failed sign-in attempts are recorded and rate limited. All activity is audited.
      </p>
    </div>
  );
}
