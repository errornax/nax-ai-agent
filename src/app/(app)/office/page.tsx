import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * The earlier office address. The full-screen office lives at /admin/office.
 * Middleware still requires a session before this redirect runs.
 */
export default function OfficeRedirectPage() {
  redirect("/admin/office");
}
