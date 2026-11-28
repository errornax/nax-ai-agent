"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useTheme } from "@/components/providers/ThemeProvider";
import { useI18n } from "@/components/providers/I18nProvider";
import { LOCALE_LABEL, LOCALES, type Locale } from "@/lib/i18n/translations";
import { Dropdown } from "@/components/ui/Dropdown";
import { NotificationCenter, type NotificationItem } from "./NotificationCenter";
import { GlobalSearch, type SearchResult } from "./GlobalSearch";

/**
 * The top navigation bar: mobile menu trigger, global search, theme switch,
 * language switch, notifications and the account menu.
 */
export function TopNav({
  notifications,
  searchResults,
  onToggleSidebar,
  account,
}: {
  notifications: NotificationItem[];
  searchResults: SearchResult[];
  onToggleSidebar: () => void;
  account: { name: string; email: string; role: string } | null;
}) {
  const { theme, toggleTheme } = useTheme();
  const { locale, setLocale, t } = useI18n();

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-[var(--nx-border)] bg-[var(--nx-bg)]/85 px-4 backdrop-blur-md">
      <button
        type="button"
        onClick={onToggleSidebar}
        aria-label={t("header.menu")}
        className="grid h-9 w-9 place-items-center rounded-[9px] text-[var(--nx-text-muted)] transition hover:bg-[var(--nx-surface-elevated)] hover:text-[var(--nx-text)] lg:hidden"
      >
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden>
          <path d="M3 5.5h14M3 10h14M3 14.5h14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>

      <div className="min-w-0 flex-1">
        <GlobalSearch results={searchResults} />
      </div>

      <div className="ms-auto flex shrink-0 items-center gap-1.5">
        {/* Language switch */}
        <Dropdown
          label={t("header.language")}
          trigger={
            <span className="flex h-9 items-center gap-1.5 rounded-[9px] px-2.5 text-[0.8125rem] font-medium text-[var(--nx-text-secondary)] transition hover:bg-[var(--nx-surface-elevated)] hover:text-[var(--nx-text)]">
              <svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden>
                <circle cx="10" cy="10" r="7.25" stroke="currentColor" strokeWidth="1.4" />
                <path d="M2.75 10h14.5M10 2.75c1.9 2 2.9 4.5 2.9 7.25S11.9 15.25 10 17.25c-1.9-2-2.9-4.5-2.9-7.25S8.1 4.75 10 2.75Z" stroke="currentColor" strokeWidth="1.4" />
              </svg>
              <span className="hidden sm:inline">{LOCALE_LABEL[locale]}</span>
            </span>
          }
          items={LOCALES.map((code: Locale) => ({
            id: code,
            label: LOCALE_LABEL[code],
            description: code === "ar" ? "RTL layout" : "LTR layout",
            onSelect: () => setLocale(code),
          }))}
        />

        {/* Theme switch */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={t("header.theme")}
          className="grid h-9 w-9 place-items-center rounded-[9px] text-[var(--nx-text-muted)] transition hover:bg-[var(--nx-surface-elevated)] hover:text-[var(--nx-text)]"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={theme}
              initial={{ opacity: 0, rotate: -40, scale: 0.8 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 40, scale: 0.8 }}
              transition={{ duration: 0.18 }}
              className="grid place-items-center"
            >
              {theme === "dark" ? (
                <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden>
                  <path
                    d="M16 11.4A6.75 6.75 0 0 1 8.6 4a6.75 6.75 0 1 0 7.4 7.4Z"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : (
                <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden>
                  <circle cx="10" cy="10" r="3.25" stroke="currentColor" strokeWidth="1.4" />
                  <path
                    d="M10 2.5v1.75M10 15.75v1.75M17.5 10h-1.75M4.25 10H2.5M15.3 4.7l-1.24 1.24M5.94 14.06l-1.24 1.24M15.3 15.3l-1.24-1.24M5.94 5.94 4.7 4.7"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                </svg>
              )}
            </motion.span>
          </AnimatePresence>
        </button>

        <NotificationCenter notifications={notifications} />

        {/* Account menu */}
        <Dropdown
          label={t("header.profile")}
          trigger={
            <span className="flex h-9 items-center gap-2 rounded-[9px] ps-1 pe-2 transition hover:bg-[var(--nx-surface-elevated)]">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--nx-accent-muted)] text-[0.6875rem] font-semibold text-[var(--nx-accent)]">
                {account?.name
                  ? account.name
                      .split(" ")
                      .map((part) => part[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()
                  : "—"}
              </span>
              <span className="hidden text-[0.8125rem] text-[var(--nx-text-secondary)] lg:inline">
                {account?.name ?? t("header.profile")}
              </span>
            </span>
          }
          items={[
            {
              id: "identity",
              label: account?.name ?? "Not signed in",
              description: account?.email,
            },
            { id: "role", label: account?.role ?? "—", description: "Signed-in role" },
            {
              id: "settings",
              label: t("nav.settings"),
              onSelect: () => {
                window.location.href = "/settings";
              },
            },
            {
              id: "logout",
              label: "Sign out",
              destructive: true,
              onSelect: async () => {
                await fetch("/api/auth/logout", { method: "POST" });
                window.location.href = "/login";
              },
            },
          ]}
        />
      </div>
    </header>
  );
}
