"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { logger } from "@/lib/logger";
import { useTranslation } from "@/components/providers/I18nProvider";

/**
 * Root error boundary.
 *
 * Renders a recoverable panel instead of a blank screen, and reports the
 * failure to the structured logger. The stack is only shown in development.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslation();

  useEffect(() => {
    logger.error("Unhandled application error", {
      message: error.message,
      digest: error.digest ?? null,
      stack: process.env.NODE_ENV === "development" ? error.stack : undefined,
    });
  }, [error]);

  return (
    <div className="grid min-h-[70vh] place-items-center px-4">
      <div className="w-full max-w-md text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-[14px] border border-[var(--nx-error-border)] bg-[var(--nx-error-muted)] text-[var(--nx-error)]">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path
              d="M12 7.5v5.5M12 16.4v.3"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </span>

        <h1 className="mt-5 text-lg font-semibold text-[var(--nx-text)]">
          {t("error.boundary.title")}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--nx-text-muted)]">
          {t("error.boundary.description")}
        </p>

        {process.env.NODE_ENV === "development" && (
          <pre className="mt-4 max-h-48 overflow-auto rounded-[10px] border border-[var(--nx-border)] bg-[var(--nx-surface-inset)] p-3 text-start text-[0.6875rem] text-[var(--nx-error)]">
            {error.message}
          </pre>
        )}

        <div className="mt-6 flex items-center justify-center gap-2">
          <Button variant="primary" onClick={reset}>
            {t("action.retry")}
          </Button>
          <Link href="/">
            <Button variant="ghost">{t("error.notFound.action")}</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
