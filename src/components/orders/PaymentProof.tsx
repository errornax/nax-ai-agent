"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "@/components/providers/I18nProvider";
import { formatDateTime } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/translations";

export interface PaymentProofItem {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
  available: boolean;
}

interface PaymentProofProps {
  orderId: string;
  locale: Locale;
  receipts: PaymentProofItem[];
}

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

function isImage(contentType: string): boolean {
  return contentType === "image/png" || contentType === "image/jpeg" || contentType === "image/webp";
}

/**
 * Show a PDF without framing the protected API response.
 *
 * The site sends X-Frame-Options: DENY on every route, so an iframe pointed
 * at the API would stay blank. The bytes are loaded by the signed-in page
 * and shown from a local object URL of type application/pdf.
 */
function PdfPreview({ href, title }: { href: string; title: string }) {
  const t = useTranslation();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    let active = true;
    setUrl(null);
    setFailed(false);

    fetch(`${href}?disposition=inline`, { credentials: "same-origin", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("unavailable");
        const type = (response.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase();
        if (type !== "application/pdf") throw new Error("unexpected");
        const bytes = await response.arrayBuffer();
        const nextUrl = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        if (!active) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        objectUrl = nextUrl;
        setUrl(nextUrl);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setFailed(true);
      });

    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [href]);

  if (failed) {
    return <p className="mt-3 text-xs text-[var(--nx-text-subtle)]">{t("orders.proof.previewFailed")}</p>;
  }
  if (!url) {
    return <p className="mt-3 text-xs text-[var(--nx-text-subtle)]">{t("orders.proof.loading")}</p>;
  }
  return (
    <iframe
      title={title}
      src={url}
      className="mt-3 h-[28rem] w-full rounded-[8px] border border-[var(--nx-border)] bg-white"
    />
  );
}

/**
 * Private receipt preview.
 *
 * The image and PDF addresses are same-origin API routes. The browser sends
 * the session cookie. The storage pointer is not part of the address.
 */
export function PaymentProof({ orderId, locale, receipts }: PaymentProofProps) {
  const t = useTranslation();
  const [zoomed, setZoomed] = useState<string | null>(null);

  return (
    <section className="nx-panel p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
          {t("orders.proof.title")}
          <span className="ms-2 font-medium text-[var(--nx-text-muted)]">/ {t("orders.proof.titleAr")}</span>
        </h2>
      </div>
      <p className="mt-2 text-[0.6875rem] leading-relaxed text-[var(--nx-text-subtle)]">
        {t("orders.proof.notVerification")}
      </p>

      {receipts.length === 0 ? (
        <p className="mt-3 text-xs text-[var(--nx-text-subtle)]">{t("orders.proof.none")}</p>
      ) : (
        <ul className="mt-4 space-y-4">
          {receipts.map((receipt) => {
            const href = `/api/orders/${orderId}/receipts/${receipt.id}`;
            const image = isImage(receipt.contentType);
            return (
              <li
                key={receipt.id}
                className="rounded-[9px] border border-[var(--nx-border)] bg-[var(--nx-surface-inset)] p-3"
              >
                <dl className="grid gap-2 text-[0.8125rem] sm:grid-cols-2">
                  <div>
                    <dt className="text-[var(--nx-text-muted)]">{t("orders.proof.filename")}</dt>
                    <dd dir="ltr" className="mt-0.5 break-all text-[var(--nx-text)]">{receipt.filename}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--nx-text-muted)]">{t("orders.proof.type")}</dt>
                    <dd dir="ltr" className="mt-0.5 text-[var(--nx-text)]">{receipt.contentType}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--nx-text-muted)]">{t("orders.proof.size")}</dt>
                    <dd className="mt-0.5 tabular-nums text-[var(--nx-text)]">{formatBytes(receipt.sizeBytes)}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--nx-text-muted)]">{t("orders.proof.uploaded")}</dt>
                    <dd className="mt-0.5 text-[var(--nx-text)]">{formatDateTime(locale, receipt.uploadedAt)}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-[var(--nx-text-muted)]">{t("orders.proof.inspection")}</dt>
                    <dd className="mt-0.5 text-[var(--nx-text)]">
                      {receipt.available ? t("orders.proof.accepted") : t("orders.proof.missingBytes")}
                    </dd>
                  </div>
                </dl>

                {receipt.available && image && (
                  <button
                    type="button"
                    className="mt-3 block w-full overflow-hidden rounded-[8px] border border-[var(--nx-border)] bg-[var(--nx-surface)]"
                    onClick={() => setZoomed(href)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`${href}?disposition=inline`}
                      alt={receipt.filename}
                      className="mx-auto max-h-72 w-full object-contain"
                    />
                  </button>
                )}

                {receipt.available && receipt.contentType === "application/pdf" && (
                  <PdfPreview href={href} title={receipt.filename} />
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  {receipt.available && (
                    <a
                      href={`${href}?disposition=inline`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-[7px] border border-[var(--nx-border)] bg-[var(--nx-surface)] px-3 py-1.5 text-xs text-[var(--nx-text)]"
                    >
                      {t("orders.proof.preview")}
                    </a>
                  )}
                  {receipt.available && image && (
                    <button
                      type="button"
                      onClick={() => setZoomed(href)}
                      className="rounded-[7px] border border-[var(--nx-border)] bg-[var(--nx-surface)] px-3 py-1.5 text-xs text-[var(--nx-text)]"
                    >
                      {t("orders.proof.zoom")}
                    </button>
                  )}
                  {receipt.available && (
                    <a
                      href={`${href}?disposition=attachment`}
                      className="rounded-[7px] border border-[var(--nx-border)] bg-[var(--nx-surface)] px-3 py-1.5 text-xs text-[var(--nx-text)]"
                    >
                      {t("orders.proof.download")}
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {zoomed && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t("orders.proof.zoom")}
        >
          <div className="max-h-full w-full max-w-5xl overflow-auto rounded-[12px] bg-[var(--nx-surface)] p-3">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => setZoomed(null)}
                className="rounded-[7px] border border-[var(--nx-border)] px-3 py-1.5 text-xs text-[var(--nx-text)]"
              >
                {t("orders.proof.close")}
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${zoomed}?disposition=inline`} alt="" className="mx-auto max-h-[85vh] w-full object-contain" />
          </div>
        </div>
      )}
    </section>
  );
}
