import { NextResponse, type NextRequest } from "next/server";
import { verifySessionToken, SESSION_COOKIE_NAME } from "@/modules/auth/session";
import { authRateLimiter, apiRateLimiter, paymentRateLimiter } from "@/lib/rate-limiter";

/**
 * Middleware.
 *
 * Performs a cheap, optimistic check: if a valid session token is present the
 * request proceeds; otherwise protected paths redirect to the login page.
 *
 * The authoritative check happens server-side in `requireSession`, because a
 * middleware check alone cannot consult the session revocation table.
 *
 * Node.js is required so this check can read SESSION_SECRET. The default Edge
 * runtime cannot, and it rejected every valid administrator session.
 */
export const runtime = "nodejs";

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
  // The site root is the public storefront. It must be an exact match:
  // a prefix check would treat every path as public.
  if (pathname === "/") return true;
  return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  // Apply rate limiting based on path
  const rateLimitResponse = await applyRateLimit(request, pathname);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const result = await verifySessionToken(token);

  if (!result.ok) {
    // Vercel Cron can call only this exact GET. The route still requires
    // EMAIL_OUTBOX_SECRET. POST and every other path keep the session check.
    if (request.method === "GET" && pathname === "/api/internal/email-outbox") {
      return NextResponse.next();
    }

    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Authentication is required." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    const loginUrl = new URL("/login", request.url);
    // Preserve the intended destination so the user returns to it.
    if (pathname !== "/") {
      loginUrl.searchParams.set("next", pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

async function applyRateLimit(request: NextRequest, pathname: string): Promise<NextResponse | null> {
  // Auth endpoints - strict rate limiting
  if (pathname === "/api/auth/login" || pathname === "/api/auth/csrf") {
    return await authRateLimiter(request);
  }

  // Payment endpoints - strict rate limiting
  if (pathname.startsWith("/api/storefront/payments") ||
      pathname.startsWith("/api/storefront/checkout") ||
      pathname.startsWith("/api/storefront/plans/checkout")) {
    return await paymentRateLimiter(request);
  }

  // API endpoints - moderate rate limiting
  if (pathname.startsWith("/api/")) {
    return await apiRateLimiter(request);
  }

  return null;
}

export const config = {
  matcher: [
    // Everything except Next.js internals and static assets.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
