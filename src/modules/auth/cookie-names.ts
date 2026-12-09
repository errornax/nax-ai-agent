/**
 * The names of the cookies and headers used by the session and CSRF layers.
 *
 * These live in their own module — with no `next/headers` import — so that
 * client components can reference the header name without pulling a
 * server-only module into the browser bundle.
 */

export const SESSION_COOKIE_NAME = "nexus_session";
export const CSRF_COOKIE_NAME = "nexus_csrf";
/** Pre-login double-submit cookie. Distinct from the session CSRF cookie. */
export const LOGIN_CSRF_COOKIE_NAME = "nexus_login_csrf";
export const SESSION_HEADER_NAME = "x-nexus-session";
export const CSRF_HEADER_NAME = "x-nexus-csrf";
