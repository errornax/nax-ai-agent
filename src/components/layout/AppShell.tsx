"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Sidebar } from "./Sidebar";
import { TopNav } from "./TopNav";
import { useI18n } from "@/components/providers/I18nProvider";
import type { NotificationItem } from "./NotificationCenter";
import type { SearchResult } from "./GlobalSearch";

export interface AppShellProps {
  children: ReactNode;
  notifications: NotificationItem[];
  searchResults: SearchResult[];
  account: { name: string; email: string; role: string } | null;
}

/**
 * Application shell: a fixed sidebar on large screens and an off-canvas
 * drawer on small screens, with the top navigation spanning the content area.
 */
export function AppShell({
  children,
  notifications,
  searchResults,
  account,
}: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { direction } = useI18n();

  // In RTL the drawer slides in from the right, so the offset must flip.
  const drawerOffset = direction === "rtl" ? "100%" : "-100%";

  // Close the drawer when the viewport grows past the mobile breakpoint.
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setDrawerOpen(false);
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return (
    <div className="flex min-h-screen bg-[var(--nx-bg)]">
      {/* Desktop sidebar */}
      <aside className="nx-no-print hidden w-60 shrink-0 border-e border-[var(--nx-border)] bg-[var(--nx-bg-subtle)] lg:block">
        <div className="sticky top-0 h-screen">
          <Sidebar />
        </div>
      </aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setDrawerOpen(false)}
              className="nx-no-print fixed inset-0 z-40 bg-[var(--nx-overlay)] backdrop-blur-[2px] lg:hidden"
              aria-hidden
            />
            <motion.aside
              initial={{ x: drawerOffset }}
              animate={{ x: 0 }}
              exit={{ x: drawerOffset }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="nx-no-print fixed inset-y-0 start-0 z-50 w-64 border-e border-[var(--nx-border)] bg-[var(--nx-bg-subtle)] lg:hidden"
            >
              <Sidebar onNavigate={() => setDrawerOpen(false)} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="nx-no-print">
          <TopNav
            notifications={notifications}
            searchResults={searchResults}
            onToggleSidebar={() => setDrawerOpen((value) => !value)}
            account={account}
          />
        </div>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-[86rem]">{children}</div>
        </main>
      </div>
    </div>
  );
}
