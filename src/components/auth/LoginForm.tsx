"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CSRF_HEADER_NAME, LOGIN_CSRF_COOKIE_NAME } from "@/modules/auth/cookie-names";
import { ensureBrowserCsrf, refreshBrowserCsrf } from "@/modules/auth/double-submit";
import { useFormat } from "@/components/providers/useFormat";
import { useTranslation } from "@/components/providers/I18nProvider";
import { LanguageSwitcher } from "@/components/i18n/LanguageSwitcher";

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
const LOGIN_CSRF_PATH = "/api/auth/login";

interface LoginPayload {
  ok?: boolean;
  error?: string;
  retryAfterSeconds?: number;
}

function isInvalidToken(status: number, error: string | undefined): boolean {
  return status === 403 && typeof error === "string" && error.startsWith("Invalid request token");
}

async function readLoginPayload(response: Response): Promise<LoginPayload> {
  try {
    return (await response.json()) as LoginPayload;
  } catch {
    return {};
  }
}

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { apiError } = useFormat();
  const t = useTranslation();

  const nextPath = searchParams.get("next") ?? "/dashboard";
  const reason = searchParams.get("reason");

  // Warm the cookie before the user submits. The value that is sent is read
  // from the cookie at submit time, not from this request's JSON body.
  useEffect(() => {
    void ensureBrowserCsrf(LOGIN_CSRF_COOKIE_NAME, LOGIN_CSRF_PATH);
  }, []);

  async function postLogin(token: string): Promise<Response> {
    return fetch(LOGIN_CSRF_PATH, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [CSRF_HEADER_NAME]: token,
      },
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify({ email, password }),
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      let token = await ensureBrowserCsrf(LOGIN_CSRF_COOKIE_NAME, LOGIN_CSRF_PATH);

      if (!token) {
        setError(t("error.api.invalidTokenReload"));
        setSubmitting(false);
        return;
      }

      let response = await postLogin(token);
      let payload = await readLoginPayload(response);

      // One refresh of the login token. Sign-in is not a financial,
      // purchase, approval, or delivery operation. A second refusal stops.
      if (isInvalidToken(response.status, payload.error)) {
        token = await refreshBrowserCsrf(LOGIN_CSRF_COOKIE_NAME, LOGIN_CSRF_PATH);
        if (token) {
          response = await postLogin(token);
          payload = await readLoginPayload(response);
        }
      }

      if (!response.ok || !payload.ok) {
        setError(apiError(payload.error) ?? t("auth.failed"));
        setSubmitting(false);
        return;
      }

      router.replace(nextPath);
      router.refresh();
    } catch {
      setError(t("auth.offline"));
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full max-w-sm">
      <div className="mb-7 text-center">
        <div className="mb-4 flex justify-center">
          <LanguageSwitcher />
        </div>
        <span className="mx-auto grid h-11 w-11 place-items-center rounded-[13px] bg-[var(--nx-accent)] text-base font-bold text-[var(--nx-accent-fg)]">
          N
        </span>
        <h1 className="mt-4 text-lg font-semibold tracking-tight text-[var(--nx-text)]">
          {t("auth.title")}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--nx-text-muted)]">{t("auth.subtitle")}</p>
      </div>

      {reason === "revoked" && (
        <div className="mb-4 rounded-[10px] border border-[var(--nx-warning-border)] bg-[var(--nx-warning-muted)] px-3.5 py-2.5 text-xs text-[var(--nx-warning)]">
          {t("auth.revoked")}
        </div>
      )}

      {reason === "inactive" && (
        <div className="mb-4 rounded-[10px] border border-[var(--nx-error-border)] bg-[var(--nx-error-muted)] px-3.5 py-2.5 text-xs text-[var(--nx-error)]">
          {t("auth.inactive")}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          type="email"
          name="email"
          label={t("common.email")}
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
          label={t("common.password")}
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
          {t("auth.submit")}
        </Button>
      </form>

      <p className="mt-6 text-center text-[0.6875rem] leading-relaxed text-[var(--nx-text-subtle)]">
        {t("auth.footnote")}
      </p>
    </div>
  );
}
