import { NextResponse, type NextRequest } from "next/server";
import { verifySessionToken, SESSION_COOKIE_NAME } from "@/modules/auth/session";

/**
 * Middleware.
 *
 * Performs a cheap, optimistic check: if a valid session token is present the
 * request proceeds; otherwise protected paths redirect to the login page.
 *
 * The authoritative check happens server-side in `requireSession`, because a
 * middleware check alone cannot consult the session revocation table.
 */

const PUBLIC_PATHS = [
  "/login",
  "/setup",
  "/api/health",
  "/api/auth/login",
  // The public storefront and its APIs are unauthenticated by design.
  "/storefront",
  "/api/storefront",
];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const result = await verifySessionToken(token);

  if (!result.ok) {
    const loginUrl = new URL("/login", request.url);
    // Preserve the intended destination so the user returns to it.
    if (pathname !== "/") {
      loginUrl.searchParams.set("next", pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Everything except Next.js internals and static assets.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
