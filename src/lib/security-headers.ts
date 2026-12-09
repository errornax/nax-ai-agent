/**
 * Response headers for every route.
 *
 * Content-Security-Policy is configured in report-only mode by default.
 * A policy tight enough to matter has to be tested against Next.js, the
 * storefront, and the WebGL office before it is enforced.
 * HSTS is added only when the deployment explicitly sets NEXUS_ENABLE_HSTS,
 * so a local HTTP server does not teach browsers to refuse the site.
 */

export interface SecurityHeader {
  key: string;
  value: string;
}

export interface SecurityHeadersOptions {
  enableHsts?: boolean;
  cspReportOnly?: boolean;
  cspReportUri?: string;
}

export function securityHeaders(options: SecurityHeadersOptions = {}): SecurityHeader[] {
  const headers: SecurityHeader[] = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=()",
    },
  ];

  if (options.enableHsts) {
    headers.push({
      key: "Strict-Transport-Security",
      value: "max-age=15552000; includeSubDomains",
    });
  }

  // Content-Security-Policy (report-only by default)
  const cspDirectives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' ws: wss:",
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ];

  // Add CSP reporting endpoint if provided
  if (options.cspReportUri) {
    cspDirectives.push(`report-uri ${options.cspReportUri}`);
    cspDirectives.push(`report-to ${options.cspReportUri}`);
  }

  const csp = cspDirectives.join("; ");

  const cspKey = options.cspReportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy";
  headers.push({ key: cspKey, value: csp });

  return headers;
}

/**
 * CSP directives that are considered unsafe and should be tightened before
 * switching to enforce mode.
 */
export const UNSAFE_CSP_DIRECTIVES = [
  "'unsafe-inline' in script-src",
  "'unsafe-eval' in script-src",
  "'unsafe-inline' in style-src",
] as const;

/**
 * CSP violations that would need to be resolved before enforce mode:
 * 1. 'unsafe-eval' in script-src - required for Next.js dev tools and some libraries
 * 2. 'unsafe-inline' in script-src - required for Next.js inline scripts
 * 3. 'unsafe-inline' in style-src - required for styled-jsx / CSS-in-JS
 *
 * To enforce CSP, these would need to be replaced with:
 * - Nonces for inline scripts/styles
 * - Hashes for static inline scripts/styles
 * - Removal of eval() usage where possible
 */
export function getCspViolationsForEnforceMode(): readonly string[] {
  return UNSAFE_CSP_DIRECTIVES;
}
