"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";

const NAV = [
  { href: "/storefront", label: "Home" },
  { href: "/storefront/catalog", label: "Products" },
  { href: "/storefront/search", label: "Search" },
  { href: "/storefront/track", label: "Track order" },
  { href: "/storefront/contact", label: "Support" },
];

export function StorefrontShell({
  children,
  cartItemCount,
}: {
  children: ReactNode;
  cartItemCount: number;
}) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--nx-bg)]">
      <header className="sticky top-0 z-30 border-b border-[var(--nx-border)] bg-[var(--nx-bg)]/88 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/storefront" className="flex shrink-0 items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-[9px] bg-[var(--nx-accent)] text-sm font-bold text-[var(--nx-accent-fg)]">
              N
            </span>
            <span className="text-sm font-semibold tracking-tight text-[var(--nx-text)]">
              NEXUS<span className="text-[var(--nx-accent)]">AI</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-[8px] px-3 py-1.5 text-[0.8125rem] text-[var(--nx-text-secondary)] transition hover:bg-[var(--nx-surface-elevated)] hover:text-[var(--nx-text)]"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/storefront/cart"
              className="relative flex h-9 items-center gap-2 rounded-[9px] border border-[var(--nx-border-strong)] px-3 text-[0.8125rem] text-[var(--nx-text-secondary)] transition hover:border-[var(--nx-accent-border)] hover:text-[var(--nx-text)]"
            >
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden>
                <path
                  d="M3 4.5h1.9l1.6 8.4a1.4 1.4 0 0 0 1.4 1.1h6.4a1.4 1.4 0 0 0 1.4-1.1L17 7H5.2"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="8.25" cy="16.25" r="1" fill="currentColor" />
                <circle cx="14.25" cy="16.25" r="1" fill="currentColor" />
              </svg>
              <span className="hidden sm:inline">Cart</span>
              {cartItemCount > 0 && (
                <span className="grid h-4.5 min-w-4.5 place-items-center rounded-full bg-[var(--nx-accent)] px-1 text-[0.625rem] font-semibold text-[var(--nx-accent-fg)]">
                  {cartItemCount}
                </span>
              )}
            </Link>

            <button
              type="button"
              onClick={() => setMenuOpen((value) => !value)}
              aria-label="Menu"
              aria-expanded={menuOpen}
              className="grid h-9 w-9 place-items-center rounded-[9px] text-[var(--nx-text-muted)] transition hover:bg-[var(--nx-surface-elevated)] md:hidden"
            >
              <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden>
                <path d="M3 5.5h14M3 10h14M3 14.5h14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>

        <AnimatePresence>
          {menuOpen && (
            <motion.nav
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden border-t border-[var(--nx-border)] md:hidden"
            >
              <ul className="space-y-0.5 px-4 py-3">
                {NAV.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setMenuOpen(false)}
                      className="block rounded-[8px] px-3 py-2 text-[0.8125rem] text-[var(--nx-text-secondary)] transition hover:bg-[var(--nx-surface-elevated)] hover:text-[var(--nx-text)]"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[var(--nx-border)] bg-[var(--nx-bg-subtle)]">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-3">
          <div>
            <p className="text-sm font-semibold text-[var(--nx-text)]">
              NEXUS<span className="text-[var(--nx-accent)]">AI</span> CORPORATION
            </p>
            <p className="mt-2 max-w-xs text-xs leading-relaxed text-[var(--nx-text-muted)]">
              Digital products delivered under control. Every order passes through a verified,
              audited workflow.
            </p>
          </div>

          <div>
            <p className="nx-eyebrow">Shop</p>
            <ul className="mt-3 space-y-1.5 text-xs">
              {NAV.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="text-[var(--nx-text-muted)] transition hover:text-[var(--nx-text)]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="nx-eyebrow">Support</p>
            <ul className="mt-3 space-y-1.5 text-xs text-[var(--nx-text-muted)]">
              <li>n.wwe5566@gmail.com</li>
              <li>Payment by bank transfer</li>
              <li>Secure manual reconciliation</li>
            </ul>
          </div>
        </div>

        <div className="border-t border-[var(--nx-border)] px-4 py-4 text-center text-[0.6875rem] text-[var(--nx-text-subtle)]">
          © {new Date().getFullYear()} NEXUS AI Corporation. All prices in SAR.
        </div>
      </footer>
    </div>
  );
}
