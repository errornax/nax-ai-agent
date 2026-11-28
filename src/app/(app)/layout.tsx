import { AppShell } from "@/components/layout/AppShell";
import { getShellData } from "@/server/shell-data";

export const dynamic = "force-dynamic";

/**
 * Layout for the authenticated application.
 *
 * The shell is server-rendered so that the sidebar, notifications and global
 * search index are populated on first paint.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { notifications, searchResults, account } = await getShellData();

  return (
    <AppShell notifications={notifications} searchResults={searchResults} account={account}>
      {children}
    </AppShell>
  );
}
