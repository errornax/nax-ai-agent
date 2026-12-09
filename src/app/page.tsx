import StorefrontHome from "./storefront/page";
import StorefrontLayout from "./storefront/layout";

export { generateMetadata } from "./storefront/layout";

export const dynamic = "force-dynamic";

/**
 * The public site root. Same storefront home as `/storefront`, without the
 * authenticated application shell.
 */
export default function HomePage() {
  return (
    <StorefrontLayout>
      <StorefrontHome />
    </StorefrontLayout>
  );
}
