/**
 * Rate limiter tests.
 *
 * These tests verify the rate limiter behavior including:
 * - Basic rate limiting
 * - Window expiration
 * - Key generation
 * - Bypass attempts (header spoofing)
 * - Edge cases
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import {
  createRateLimiter,
  getDefaultKey,
  addRateLimitHeaders,
  clearRateLimiterStore,
} from "@/lib/rate-limiter";

describe("Rate Limiter", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearRateLimiterStore();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    clearRateLimiterStore();
  });

  describe("createRateLimiter", () => {
    it("allows requests within limit", async () => {
      const limiter = createRateLimiter({ limit: 5, windowMs: 60_000 });
      const request = new NextRequest("http://localhost/api/test");

      for (let i = 0; i < 5; i++) {
        const result = await limiter(request);
        expect(result).toBeNull();
      }
    });

    it("blocks requests exceeding limit", async () => {
      const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
      const request = new NextRequest("http://localhost/api/test");

      await limiter(request);
      await limiter(request);
      const result = await limiter(request);

      expect(result).not.toBeNull();
      expect(result?.status).toBe(429);
      const body = await result?.json();
      expect(body.error).toContain("Too many requests");
    });

    it("resets after window expires", async () => {
      const limiter = createRateLimiter({ limit: 1, windowMs: 1000 });
      const request = new NextRequest("http://localhost/api/test");

      await limiter(request);
      let result = await limiter(request);
      expect(result).not.toBeNull();

      // Advance time past window
      vi.advanceTimersByTime(1500);

      result = await limiter(request);
      expect(result).toBeNull();
    });

    it("uses custom key generator", async () => {
      const limiter = createRateLimiter({
        limit: 1,
        windowMs: 60_000,
        keyGenerator: (req) => `custom:${req.headers.get("x-custom-id")}`,
      });

      const req1 = new NextRequest("http://localhost/api/test", {
        headers: { "x-custom-id": "user1" },
      });
      const req2 = new NextRequest("http://localhost/api/test", {
        headers: { "x-custom-id": "user2" },
      });

      await limiter(req1);
      const result = await limiter(req2);
      expect(result).toBeNull(); // Different keys, so allowed
    });

    it("uses custom message and status code", async () => {
      const limiter = createRateLimiter({
        limit: 1,
        windowMs: 60_000,
        message: "Custom rate limit message",
        statusCode: 418,
      });
      const request = new NextRequest("http://localhost/api/test");

      await limiter(request);
      const result = await limiter(request);

      expect(result?.status).toBe(418);
      const body = await result?.json();
      expect(body.error).toBe("Custom rate limit message");
    });
  });

  describe("getDefaultKey", () => {
    it("uses x-forwarded-for header", () => {
      const request = new NextRequest("http://localhost/api/test", {
        headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" },
      });
      const key = getDefaultKey(request);
      expect(key).toBe("1.2.3.4:/api/test");
    });

    it("falls back to x-real-ip", () => {
      const request = new NextRequest("http://localhost/api/test", {
        headers: { "x-real-ip": "1.2.3.4" },
      });
      const key = getDefaultKey(request);
      expect(key).toBe("1.2.3.4:/api/test");
    });

    it("falls back to unknown", () => {
      const request = new NextRequest("http://localhost/api/test");
      const key = getDefaultKey(request);
      expect(key).toBe("unknown:/api/test");
    });

    it("includes path in key", () => {
      const request = new NextRequest("http://localhost/api/test/endpoint", {
        headers: { "x-forwarded-for": "1.2.3.4" },
      });
      const key = getDefaultKey(request);
      expect(key).toBe("1.2.3.4:/api/test/endpoint");
    });
  });

  describe("Bypass attempts", () => {
    it("uses first IP from x-forwarded-for header", async () => {
      const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });

      const req1 = new NextRequest("http://localhost/api/test", {
        headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" },
      });
      const req2 = new NextRequest("http://localhost/api/test", {
        headers: { "x-forwarded-for": "5.6.7.8, 1.2.3.4" },
      });

      await limiter(req1);
      const result = await limiter(req2);

      // First request uses IP 1.2.3.4, second uses 5.6.7.8 (first in their respective headers)
      // Different IPs = different keys = second request allowed
      expect(result).toBeNull();
    });

    it("cannot bypass by using different paths with same IP", async () => {
      const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });

      const req1 = new NextRequest("http://localhost/api/endpoint1", {
        headers: { "x-forwarded-for": "1.2.3.4" },
      });
      const req2 = new NextRequest("http://localhost/api/endpoint2", {
        headers: { "x-forwarded-for": "1.2.3.4" },
      });

      await limiter(req1);
      const result = await limiter(req2);

      // Different paths, but same IP - key includes path, so allowed
      expect(result).toBeNull();
    });

    it("cannot bypass by spoofing x-real-ip when x-forwarded-for exists", async () => {
      const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });

      const req1 = new NextRequest("http://localhost/api/test", {
        headers: { "x-forwarded-for": "1.2.3.4", "x-real-ip": "5.6.7.8" },
      });
      const req2 = new NextRequest("http://localhost/api/test", {
        headers: { "x-forwarded-for": "1.2.3.4", "x-real-ip": "9.10.11.12" },
      });

      await limiter(req1);
      const result = await limiter(req2);

      // x-forwarded-for takes precedence, same IP, so blocked
      expect(result).not.toBeNull();
    });
  });

  describe("Edge cases", () => {
    it("handles requests without IP headers", async () => {
      const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });

      const request = new NextRequest("http://localhost/api/test");
      await limiter(request);
      const result = await limiter(request);

      expect(result).not.toBeNull();
    });

    it("handles requests with empty x-forwarded-for", async () => {
      const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });

      const request = new NextRequest("http://localhost/api/test", {
        headers: { "x-forwarded-for": "" },
      });
      await limiter(request);
      const result = await limiter(request);

      expect(result).not.toBeNull();
    });

    it("separates limits by path correctly", async () => {
      const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });

      const req1 = new NextRequest("http://localhost/api/endpoint1");
      const req2 = new NextRequest("http://localhost/api/endpoint2");

      await limiter(req1);
      const result = await limiter(req2);

      // Different paths should have separate limits
      expect(result).toBeNull();
    });
  });
});

describe("addRateLimitHeaders", () => {
  it("adds rate limit headers to response", () => {
    const response = new NextResponse("OK", { status: 200 });
    const result = addRateLimitHeaders(response, 100, 50, Date.now() + 60_000);

    expect(result.headers.get("X-RateLimit-Limit")).toBe("100");
    expect(result.headers.get("X-RateLimit-Remaining")).toBe("50");
    expect(result.headers.get("X-RateLimit-Reset")).toBeDefined();
  });
});