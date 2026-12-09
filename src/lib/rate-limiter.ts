/**
 * In-memory rate limiter for API routes.
 *
 * Simple sliding window implementation. For production use with multiple
 * instances, consider Redis-based rate limiting.
 */

import { NextRequest, NextResponse } from "next/server";

interface RateLimitEntry {
  count: number;
  resetTime: number;
}

export const store = new Map<string, RateLimitEntry>();

/**
 * Clear the rate limiter store (for testing purposes).
 */
export function clearRateLimiterStore(): void {
  store.clear();
}

/**
 * Clean up expired entries periodically
 */
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of store.entries()) {
    if (entry.resetTime < now) {
      store.delete(key);
    }
  }
}, 60_000);

export interface RateLimitConfig {
  /** Maximum requests allowed in the window */
  limit: number;
  /** Window size in milliseconds */
  windowMs: number;
  /** Key generator function - defaults to IP-based */
  keyGenerator?: (request: NextRequest) => string;
  /** Custom message for rate limit exceeded */
  message?: string;
  /** Status code for rate limit response */
  statusCode?: number;
}

const DEFAULT_CONFIG: RateLimitConfig = {
  limit: 100,
  windowMs: 60_000, // 1 minute
  message: "Too many requests. Please try again later.",
  statusCode: 429,
};

export function createRateLimiter(config: Partial<RateLimitConfig> = {}) {
  const finalConfig = { ...DEFAULT_CONFIG, ...config };

  return async function rateLimit(request: NextRequest): Promise<NextResponse | null> {
    const key = finalConfig.keyGenerator
      ? finalConfig.keyGenerator(request)
      : getDefaultKey(request);

    const now = Date.now();
    const entry = store.get(key);

    if (!entry || entry.resetTime < Date.now()) {
      // First request or window expired
      store.set(key, {
        count: 1,
        resetTime: Date.now() + finalConfig.windowMs,
      });
      return null; // Allow request
    }

    if (entry.count >= finalConfig.limit) {
      // Rate limit exceeded
      const retryAfter = Math.ceil((entry.resetTime - Date.now()) / 1000);
      return NextResponse.json(
        { error: finalConfig.message },
        {
          status: finalConfig.statusCode,
          headers: {
            "Retry-After": String(retryAfter),
            "X-RateLimit-Limit": String(finalConfig.limit),
            "X-RateLimit-Remaining": "0",
            "X-RateLimit-Reset": String(Math.ceil(entry.resetTime / 1000)),
          },
        }
      );
    }

    // Increment count and allow
    entry.count += 1;
    const remaining = finalConfig.limit - entry.count;

    // We'll add headers in the response middleware
    return null;
  };
}

/**
 * Default key generator based on IP address
 */
export function getDefaultKey(request: NextRequest): string {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  const path = new URL(request.url).pathname;
  return `${ip}:${path}`;
}

/**
 * Pre-configured rate limiters for common use cases
 */

// Strict rate limiter for authentication endpoints
export const authRateLimiter = createRateLimiter({
  limit: 5,
  windowMs: 15 * 60 * 1000, // 15 minutes
  message: "Too many login attempts. Please try again later.",
  statusCode: 429,
});

// Moderate rate limiter for API endpoints
export const apiRateLimiter = createRateLimiter({
  limit: 60,
  windowMs: 60 * 1000, // 1 minute
  message: "Too many requests. Please try again later.",
  statusCode: 429,
});

// Lenient rate limiter for general API
export const generalApiRateLimiter = createRateLimiter({
  limit: 100,
  windowMs: 60 * 1000, // 1 minute
  message: "Too many requests. Please try again later.",
  statusCode: 429,
});

// Strict rate limiter for payment endpoints
export const paymentRateLimiter = createRateLimiter({
  limit: 10,
  windowMs: 60 * 1000, // 1 minute
  message: "Too many payment requests. Please try again later.",
  statusCode: 429,
});

/**
 * Middleware helper to add rate limit headers to successful responses
 */
export function addRateLimitHeaders(
  response: NextResponse,
  limit: number,
  remaining: number,
  resetTime: number
): NextResponse {
  response.headers.set("X-RateLimit-Limit", String(limit));
  response.headers.set("X-RateLimit-Remaining", String(remaining));
  response.headers.set("X-RateLimit-Reset", String(Math.ceil(resetTime / 1000)));
  return response;
}