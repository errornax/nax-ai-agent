"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useTranslation } from "@/components/providers/I18nProvider";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

/**
 * Global search.
 *
 * The command palette is a real search surface over orders, customers and
 * products. It only displays results that exist in the database — there is no
 * placeholder or sample data.
 */
export interface SearchResult {
  id: string;
  type: "order" | "customer" | "product";
  title: string;
  subtitle: string;
  href: string;
}

export interface GlobalSearchProps {
  /** Loaded server-side and passed in. */
  results: SearchResult[];
}

export function GlobalSearch({ results }: GlobalSearchProps) {
  const t = useTranslation();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Cmd/Ctrl+K opens the search.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const normalized = query.trim().toLowerCase();
  const matches = normalized
    ? results.filter(
        (result) =>
          result.title.toLowerCase().includes(normalized) ||
          result.subtitle.toLowerCase().includes(normalized),
      )
    : results.slice(0, 6);

  return (
    <div ref={containerRef} className="relative w-full max-w-md">
      <div className="relative">
        <Input
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => setOpen(true)}
          placeholder={t("header.search")}
          aria-label={t("header.search")}
          leadingIcon={
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
              <circle cx="7" cy="7" r="4.25" stroke="currentColor" strokeWidth="1.4" />
              <path d="m10.2 10.2 3 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          }
          trailingSlot={
            <kbd className="rounded border border-[var(--nx-border-strong)] px-1.5 py-0.5 font-sans text-[0.625rem] text-[var(--nx-text-muted)]">
              ⌘K
            </kbd>
          }
          className="h-9 bg-[var(--nx-surface-inset)]"
        />
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className="absolute inset-x-0 top-[calc(100%+6px)] z-40 overflow-hidden rounded-[12px] border border-[var(--nx-border)] bg-[var(--nx-surface-overlay)] shadow-[var(--nx-shadow-lg)]"
          >
            {matches.length === 0 ? (
              <p className="px-4 py-6 text-center text-[0.8125rem] text-[var(--nx-text-muted)]">
                {t("state.empty.description")}
              </p>
            ) : (
              <ul className="max-h-80 overflow-y-auto p-1.5">
                {matches.map((result) => (
                  <li key={`${result.type}-${result.id}`}>
                    <a
                      href={result.href}
                      className="flex items-start gap-2.5 rounded-[8px] px-2.5 py-2 transition-colors hover:bg-[var(--nx-surface-elevated)]"
                    >
                      <span className="mt-0.5 text-[var(--nx-text-subtle)]" aria-hidden>
                        {result.type === "order" ? "◧" : result.type === "customer" ? "◉" : "◇"}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[0.8125rem] text-[var(--nx-text)]">
                          {result.title}
                        </span>
                        <span className="block truncate text-xs text-[var(--nx-text-muted)]">
                          {result.subtitle}
                        </span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
