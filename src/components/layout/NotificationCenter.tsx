"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useTranslation } from "@/components/providers/I18nProvider";

export interface NotificationItem {
  id: string;
  title: string;
  body?: string;
  tone: "neutral" | "accent" | "success" | "warning" | "error";
  timestamp?: string;
  read: boolean;
}

/**
 * Notification centre. Notifications are supplied by the caller; the panel
 * only presents and marks them read locally.
 */
export function NotificationCenter({ notifications }: { notifications: NotificationItem[] }) {
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(notifications);

  const unread = items.filter((item) => !item.read).length;

  const markAllRead = () => setItems((current) => current.map((item) => ({ ...item, read: true })));

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={t("header.notifications")}
        aria-expanded={open}
        className="relative grid h-9 w-9 place-items-center rounded-[9px] text-[var(--nx-text-muted)] transition hover:bg-[var(--nx-surface-elevated)] hover:text-[var(--nx-text)]"
      >
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden>
          <path
            d="M10 2.75a4.75 4.75 0 0 0-4.75 4.75v2.6L4 12.1c-.3.55.06 1.25.7 1.25h10.6c.64 0 1-.7.7-1.25l-1.25-2a.9.9 0 0 1-.15-.48v-2.6A4.75 4.75 0 0 0 10 2.75Z"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M8.25 15.75a1.85 1.85 0 0 0 3.5 0" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>

        {unread > 0 && (
          <span className="absolute end-1.5 top-1.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-[var(--nx-error)] px-1 text-[0.5625rem] font-semibold text-white">
            {unread}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} aria-hidden />
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
              className="absolute end-0 top-[calc(100%+8px)] z-40 w-[min(21rem,calc(100vw-2rem))] overflow-hidden rounded-[12px] border border-[var(--nx-border)] bg-[var(--nx-surface-overlay)] shadow-[var(--nx-shadow-lg)]"
            >
              <div className="flex items-center justify-between border-b border-[var(--nx-border)] px-4 py-3">
                <p className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
                  {t("header.notifications")}
                </p>
                {unread > 0 && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="text-xs font-medium text-[var(--nx-accent)] hover:underline"
                  >
                    Mark all read
                  </button>
                )}
              </div>

              {items.length === 0 ? (
                <p className="px-4 py-8 text-center text-[0.8125rem] text-[var(--nx-text-muted)]">
                  {t("header.notificationsEmpty")}
                </p>
              ) : (
                <ul className="nx-scroll max-h-80 overflow-y-auto p-1.5">
                  {items.map((item) => (
                    <li key={item.id}>
                      <div
                        className={[
                          "flex items-start gap-2.5 rounded-[8px] px-2.5 py-2.5",
                          item.read ? "opacity-60" : "",
                        ].join(" ")}
                      >
                        <span
                          className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{
                            background:
                              item.tone === "accent"
                                ? "var(--nx-accent)"
                                : item.tone === "success"
                                  ? "var(--nx-success)"
                                  : item.tone === "warning"
                                    ? "var(--nx-warning)"
                                    : item.tone === "error"
                                      ? "var(--nx-error)"
                                      : "var(--nx-text-subtle)",
                          }}
                          aria-hidden
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[0.8125rem] font-medium text-[var(--nx-text)]">
                            {item.title}
                          </p>
                          {item.body && (
                            <p className="mt-0.5 text-xs leading-relaxed text-[var(--nx-text-muted)]">
                              {item.body}
                            </p>
                          )}
                          {item.timestamp && (
                            <p className="mt-1 text-[0.6875rem] text-[var(--nx-text-subtle)]">
                              {item.timestamp}
                            </p>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
